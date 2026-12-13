// A block of cells cut and pasted, as Excel's Cut and Paste and Google Sheets' CutPasteRequest do it: the cells
// (values, formulas, formats, styles) and their notes land at the destination, replacing what was there, and the
// source is left empty; every formula, defined name, conditional format and validation formula, and pivot source on
// every sheet has its references to the block follow it, and those to the cells the paste overwrote become `#REF!`
// (cellMove.ts). A formula moved keeps reading the cells it read: it is not offset as a copy is. Pure.

import { arrayFormulaRanges } from "agentcalc/internal/arrayFormulaRanges";
import { withReferencesMoved } from "agentcalc/internal/referenceShift";
import { EXCEL_COLUMNS, EXCEL_ROWS } from "agentcalc/internal/excelGrid";
import { isRecord } from "agentcalc/internal/guards";
import type { CellMove } from "agentcalc/internal/cellMove";
import type { CellBlock } from "./cellBlocks";
import { readArea } from "./conditionalFormat";
import { VALIDATION_FORMULA_KEYS, withRuleFormulasRewritten } from "./conditionalFormatRewrite";
import { areaName } from "./explainText";
import { withFormulasRewritten } from "./formulaRewrite";
import { readMerges } from "./mergedCells";
import { readNoteCell } from "./cellNotes";
import { formulaIn } from "./workbookCells";
import { indexToColumn } from "agentcalc/internal/parser";
import type { SpreadsheetSheet, StorableCell } from "./types";

/** A move asked for: `area` of the sheet at `from` put with its top-left at `top`, `left` of the sheet at `to`; 0-based. */
export interface CellMovePlan {
  from: number;
  area: CellBlock;
  to: number;
  top: number;
  left: number;
}

/** Where the plan pastes the block. */
export const destinationOf = ({ area, top, left }: CellMovePlan): CellBlock => ({
  top,
  left,
  bottom: top + area.bottom - area.top,
  right: left + area.right - area.left,
});

const overlaps = (a: CellBlock, b: CellBlock): boolean => a.top <= b.bottom && b.top <= a.bottom && a.left <= b.right && b.left <= a.right;
const within = (inner: CellBlock, outer: CellBlock): boolean =>
  outer.top <= inner.top && inner.bottom <= outer.bottom && outer.left <= inner.left && inner.right <= outer.right;

/** Something on a sheet a move may not cut through, and how to name it. */
interface Obstacle {
  block: CellBlock;
  what: string;
}

/** The ranges a sheet's rules (conditional formats or validations) cover, each named by `what`. */
const ruleObstacles = (rules: unknown, sheetRows: number, what: string): Obstacle[] =>
  (Array.isArray(rules) ? rules : []).flatMap((rule: unknown) => {
    const block = isRecord(rule) ? readArea(rule["range"], sheetRows) : null;
    return block === null ? [] : [{ block, what }];
  });

const ranged = (list: unknown, key: string, what: string): Obstacle[] =>
  (Array.isArray(list) ? list : []).flatMap((entry: unknown) => {
    const block = isRecord(entry) ? readArea(entry[key], EXCEL_ROWS) : null;
    return block === null ? [] : [{ block, what }];
  });

/** The ranges of a sheet's Excel tables and data tables, and its pivots' anchor cells. */
function objectObstacles(sheet: SpreadsheetSheet): Obstacle[] {
  return [...ranged(sheet.tables, "range", "a table"), ...ranged(sheet.dataTables, "range", "a data table"), ...ranged(sheet.pivots, "at", "a pivot table")];
}

/** What on `sheet` a move may not cut: merges, legacy array formulas, tables, pivots, conditional formats and validation. */
function sheetObstacles(sheet: SpreadsheetSheet): Obstacle[] {
  const merges = readMerges(sheet.merges).blocks.map((block) => ({ block, what: "a merged block" }));
  const arrays = [...arrayFormulaRanges(sheet.arrayFormulas).values()].map(({ row, col, rows, columns }) => ({
    block: { top: row, left: col, bottom: row + rows - 1, right: col + columns - 1 },
    what: "an array formula",
  }));
  // A whole column (`A:A`) is read to the grid's last row: the cells a move takes may lie past the sheet's data.
  const rows = EXCEL_ROWS;
  const rules = [...ruleObstacles(sheet.conditionalFormats, rows, "a conditional format"), ...ruleObstacles(sheet.validations, rows, "a data validation rule")];
  return [...merges, ...arrays, ...objectObstacles(sheet), ...rules];
}

/** Why the block cannot be pasted where the plan puts it, or null. */
function placeProblem(plan: CellMovePlan): string | null {
  const destination = destinationOf(plan);
  if (destination.bottom >= EXCEL_ROWS || destination.right >= EXCEL_COLUMNS) return "the block would land past Excel's grid";
  return null;
}

/** Why `obstacles` (on the sheet `block` is on) stop the move, or null; `spills` are the sheet's multi-cell answers. */
function obstacleProblem(
  block: CellBlock,
  obstacles: readonly Obstacle[],
  spills: readonly CellBlock[],
  movedSpill: (spill: CellBlock) => boolean,
): string | null {
  const hit = obstacles.find((obstacle) => overlaps(obstacle.block, block));
  if (hit !== undefined)
    return `${hit.what} covers ${areaName({ ...hit.block, sheet: "" }, "")}, which the move would cut: Excel moves it with the cells, and this does not yet`;
  const spill = spills.find((area) => overlaps(area, block) && !movedSpill(area));
  return spill === undefined ? null : `the range cuts the answer spilled over ${areaName({ ...spill, sheet: "" }, "")}: move the whole answer or none of it`;
}

/** Why the move cannot be made, or null; `spills` are each sheet's multi-cell spilled answers. */
function moveProblem(sheets: readonly SpreadsheetSheet[], plan: CellMovePlan, spills: readonly (readonly CellBlock[])[]): string | null {
  const [source, target] = [sheets[plan.from], sheets[plan.to]];
  if (source === undefined || target === undefined) return "the sheet is not in the workbook";
  const destination = destinationOf(plan);
  const keptWhole = (area: CellBlock): boolean => within(area, plan.area);
  const overwritten = (area: CellBlock): boolean => within(area, destination);
  return (
    placeProblem(plan) ??
    obstacleProblem(plan.area, sheetObstacles(source), spills[plan.from] ?? [], keptWhole) ??
    obstacleProblem(
      destination,
      sheetObstacles(target),
      spills[plan.to] ?? [],
      (area) => overwritten(area) || (plan.from === plan.to && within(area, plan.area)),
    )
  );
}

/** The move as the reference rule reads it: 1-based, sheets by name. */
function referenceMove(sheets: readonly SpreadsheetSheet[], plan: CellMovePlan): CellMove {
  const { top, left, bottom, right } = plan.area;
  return {
    sheet: sheets[plan.from]?.name ?? "",
    area: { top: top + 1, left: left + 1, bottom: bottom + 1, right: right + 1 },
    toSheet: sheets[plan.to]?.name ?? "",
    rows: plan.top - top,
    cols: plan.left - left,
  };
}

/** The block's cells as they land, each formula read where it was and written where it lands. */
function movedBlock(sheets: readonly SpreadsheetSheet[], plan: CellMovePlan, carry: (formula: string) => string): StorableCell[][] {
  const rows = Array.from({ length: plan.area.bottom - plan.area.top + 1 }, (_, offset) => sheets[plan.from]?.data[plan.area.top + offset] ?? []);
  return rows.map((cells) =>
    Array.from({ length: plan.area.right - plan.area.left + 1 }, (_, offset): StorableCell => {
      const cell = cells[plan.area.left + offset] ?? null;
      const formula = formulaIn(cell);
      if (formula === null) return cell;
      const rewritten = carry(formula);
      return typeof cell === "object" && cell !== null ? { ...cell, v: rewritten } : rewritten;
    }),
  );
}

/** The last index from `first` to `last` at which `filled` holds, or `first - 1`. */
const lastFilled = (first: number, last: number, filled: (index: number) => boolean): number =>
  Array.from({ length: last - first + 1 }, (_, offset) => first + offset).findLast(filled) ?? first - 1;

/** `data` with the cells of `block` set by `cellAt`; rows and cells past the data are added only for what is not empty. */
function withBlockWritten(data: readonly (readonly StorableCell[])[], block: CellBlock, cellAt: (row: number, col: number) => StorableCell): StorableCell[][] {
  const lastInRow = (row: number): number => lastFilled(block.left, block.right, (col) => cellAt(row, col) !== null);
  const lastRow = lastFilled(block.top, block.bottom, (row) => lastInRow(row) >= block.left);
  return Array.from({ length: Math.max(data.length, lastRow + 1) }, (_, row) => {
    const existing = data[row] ?? [];
    if (row < block.top || row > block.bottom) return [...existing];
    const width = Math.max(existing.length, lastInRow(row) + 1);
    return Array.from({ length: width }, (__, col) => (col < block.left || col > block.right ? (existing[col] ?? null) : cellAt(row, col)));
  });
}

const withData = (sheet: SpreadsheetSheet, data: StorableCell[][]): SpreadsheetSheet => ({ ...sheet, data });

/** The workbook's cells moved: the source emptied, then the block written at the destination. */
function withCellsMoved(sheets: readonly SpreadsheetSheet[], plan: CellMovePlan, block: readonly (readonly StorableCell[])[]): SpreadsheetSheet[] {
  const destination = destinationOf(plan);
  const emptiedData = (sheet: SpreadsheetSheet): StorableCell[][] => withBlockWritten(sheet.data, plan.area, () => null);
  const movedData = (sheet: SpreadsheetSheet): StorableCell[][] =>
    withBlockWritten(sheet.data, destination, (row, col) => block[row - destination.top]?.[col - destination.left] ?? null);
  const emptied = sheets.map((sheet, index) => (index === plan.from ? withData(sheet, emptiedData(sheet)) : sheet));
  return emptied.map((sheet, index) => (index === plan.to ? withData(sheet, movedData(sheet)) : sheet));
}

const noteText = (cell: { row: number; col: number }): string => `${indexToColumn(cell.col)}${cell.row + 1}`;

/** A note's place after the move: moved with its cell, dropped when the paste overwrote it, else where it was. */
function notePlace(
  place: { row: number; col: number },
  onSource: boolean,
  onTarget: boolean,
  plan: CellMovePlan,
): { row: number; col: number } | "moved" | null {
  const inSource = onSource && within({ top: place.row, left: place.col, bottom: place.row, right: place.col }, plan.area);
  if (inSource) return "moved";
  return onTarget && within({ top: place.row, left: place.col, bottom: place.row, right: place.col }, destinationOf(plan)) ? null : place;
}

/** A note of the sheet at `index` after the move: the notes it leaves there, and those it carries to the destination's sheet. */
function noteAfter(note: unknown, index: number, plan: CellMovePlan): { stays: unknown[]; carried: unknown[] } {
  const place = isRecord(note) ? readNoteCell(note["cell"]) : null;
  if (place === null || !isRecord(note)) return { stays: [note], carried: [] };
  const landing = notePlace(place, index === plan.from, index === plan.to, plan);
  if (landing === null) return { stays: [], carried: [] };
  if (landing !== "moved") return { stays: [note], carried: [] };
  const relocated = { ...note, cell: noteText({ row: place.row + plan.top - plan.area.top, col: place.col + plan.left - plan.area.left }) };
  return plan.from === plan.to ? { stays: [relocated], carried: [] } : { stays: [], carried: [relocated] };
}

/** Each sheet's notes after the move: the block's carried with their cells, the destination's own dropped, the rest in order. */
function withNotesMoved(sheets: readonly SpreadsheetSheet[], plan: CellMovePlan): SpreadsheetSheet[] {
  const touched = (sheet: SpreadsheetSheet, index: number): boolean => Array.isArray(sheet.notes) && (index === plan.from || index === plan.to);
  const fates = sheets.map((sheet, index) =>
    touched(sheet, index) && Array.isArray(sheet.notes) ? sheet.notes.map((note: unknown) => noteAfter(note, index, plan)) : null,
  );
  const carried = fates.flatMap((list) => list?.flatMap((fate) => fate.carried) ?? []);
  return sheets.map((sheet, index) => {
    const list = fates[index];
    const stays = list === null || list === undefined ? sheet.notes : list.flatMap((fate) => fate.stays);
    const notes = index === plan.to && carried.length > 0 ? [...(Array.isArray(stays) ? stays : []), ...carried] : stays;
    return notes === sheet.notes ? sheet : { ...sheet, notes };
  });
}

/** A sheet's conditional formats', validations' and pivot sources' formulas rewritten by `rewrite`; a list it lacks stays absent. */
function withAsidesRewritten(sheet: SpreadsheetSheet, rewrite: (formula: string) => string): SpreadsheetSheet {
  const formats = sheet.conditionalFormats === undefined ? {} : { conditionalFormats: withRuleFormulasRewritten(sheet.conditionalFormats, rewrite) };
  const validations = sheet.validations === undefined ? {} : { validations: withRuleFormulasRewritten(sheet.validations, rewrite, VALIDATION_FORMULA_KEYS) };
  const source = (pivot: unknown): unknown =>
    isRecord(pivot) && typeof pivot["source"] === "string" ? { ...pivot, source: rewrite(`=${pivot["source"]}`).slice(1) } : pivot;
  const pivots = Array.isArray(sheet.pivots) ? { pivots: sheet.pivots.map(source) } : {};
  return { ...sheet, ...formats, ...validations, ...pivots };
}

/** The workbook after the move, or why it cannot be made; `spills` are each sheet's multi-cell spilled answers. */
export function withBlockMoved(
  sheets: readonly SpreadsheetSheet[],
  plan: CellMovePlan,
  spills: readonly (readonly CellBlock[])[],
): SpreadsheetSheet[] | string {
  const problem = moveProblem(sheets, plan, spills);
  if (problem !== null) return problem;
  const sheetNames = sheets.map((sheet) => sheet.name);
  const move = referenceMove(sheets, plan);
  const rewrite = (formula: string, sheet: string): string => withReferencesMoved(formula, { sheet, sheetNames }, move);
  const block = movedBlock(sheets, plan, (formula) => withReferencesMoved(formula, { sheet: move.sheet, sheetNames }, move, move.toSheet));
  const rewritten = withFormulasRewritten(sheets, rewrite).map((sheet) => withAsidesRewritten(sheet, (formula) => rewrite(formula, sheet.name)));
  return withNotesMoved(withCellsMoved(rewritten, plan, block), plan);
}
