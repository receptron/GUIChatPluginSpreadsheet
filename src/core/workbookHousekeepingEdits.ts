// The housekeeping edits (housekeepingRequests.ts): trim, split, find and replace, moving and duplicating
// sheets, and removing duplicate rows.

import { EXCEL_COLUMNS } from "agentcalc/internal/excelGrid";
import { cellName, areaName } from "./explainText";
import { calculatedWorkbook } from "./workbookCells";
import { isBlankStored } from "./blankStored";
import { withSheetDuplicated, withSheetMoved } from "./sheetEdit";
import { cutText } from "./cutText";
import { movableRows, type SortPlanned } from "./sortPlan";
import { wholeLinesBlock, wholeLinesOf } from "./axisRange";
import { trimOutcome } from "./textTrim";
import { splitOutcome } from "./textSplit";
import { cellReplace, replacerOf, searchedCellOf, type CellReplace, type Replacer } from "./findReplace";
import { emptySheetsOf, formulaReadable } from "./formulaReadable";
import { firstOfEach, notesOutside, removalOrder } from "./duplicateRemoval";
import { isHousekeepingOp, type HousekeepingEdit } from "./housekeepingRequests";
import { indexToColumn } from "agentcalc/internal/parser";
import type { WorkbookEdit } from "./editRequests";
import type { CellArea } from "./errorOrigins";
import type { CellBlock } from "./cellBlocks";
import type { SpreadsheetSheet, StorableCell } from "./types";
import { moveRows } from "./workbookCellEdits";
import {
  type EditState,
  type PlannedWrite,
  type TrackedSheet,
  adopt,
  areaNamed,
  blankArea,
  cellValueOf,
  formatOf,
  formulasChanged,
  insideArea,
  nameOf,
  sheetNamed,
  sheetsOf,
  writePlanned,
  writtenCell,
} from "./workbookEditState";

/** The widest row of a sheet's data. */
const widthOf = (sheet: SpreadsheetSheet): number => sheet.data.reduce((widest, cells) => Math.max(widest, cells.length), 0);

/** Every cell a sheet's data holds, as an area of the sheet. */
const wholeSheet = (tracked: TrackedSheet): CellArea => ({
  sheet: tracked.sheet.name,
  top: 0,
  bottom: tracked.sheet.data.length - 1,
  left: 0,
  right: widthOf(tracked.sheet) - 1,
});

/** The sheet and area a written range names, whole rows or columns (`Data!B:B`) cut to the sheet's data; or why it names none. */
function regionNamed(state: EditState, written: string): { tracked: TrackedSheet; area: CellArea } | string {
  const named = areaNamed(state, written);
  const lines = typeof named === "string" ? wholeLinesOf(written) : null;
  if (lines === null) return named;
  const tracked = sheetNamed(state, lines.sheet);
  if (tracked === null) return `the workbook has no sheet named "${cutText(lines.sheet ?? "")}"`;
  return { tracked, area: { sheet: tracked.sheet.name, ...wholeLinesBlock(lines, tracked.sheet.data.length, widthOf(tracked.sheet)) } };
}

/** A cell the sheet's data holds, and where. */
interface PlacedCell {
  row: number;
  col: number;
  cell: StorableCell;
}

/** The cells of `area` the sheet's data holds, in reading order. */
const cellsIn = (sheet: SpreadsheetSheet, area: CellBlock): PlacedCell[] =>
  sheet.data
    .slice(area.top, area.bottom + 1)
    .flatMap((cells, offset) =>
      cells
        .slice(area.left, area.right + 1)
        .flatMap((cell, colOffset) => (cell === null ? [] : [{ row: area.top + offset, col: area.left + colOffset, cell }])),
    );

/** The text constants of `area`, formulas left out. */
const textCellsIn = (sheet: SpreadsheetSheet, area: CellBlock): (PlacedCell & { text: string })[] =>
  cellsIn(sheet, area).flatMap((placed) => {
    const value = cellValueOf(placed.cell);
    return typeof value === "string" && !value.startsWith("=") ? [{ ...placed, text: value }] : [];
  });

/** A write of the value `text` to a cell of the tracked sheet `id`, its format and style kept, as a `set` writes it. */
const valueWrite = (id: number, row: number, col: number, text: string): PlannedWrite => ({
  place: { id, row, col },
  asked: { v: text },
  cellAfter: (existing) => writtenCell(existing, { v: text }),
});

/** The clause counting cells left as they were, or nothing when there are none. */
const leftClause = (count: number, why: string): string => (count === 0 ? "" : `, leaving ${count} cell(s) as they were: ${why}`);

function applyTrim(state: EditState, range: string, edit: number): string[] {
  const named = regionNamed(state, range);
  if (typeof named === "string") return [named];
  const outcomes = textCellsIn(named.tracked.sheet, named.area).map(({ row, col, text, cell }) => ({ row, col, outcome: trimOutcome(text, formatOf(cell)) }));
  const writes = outcomes.flatMap(({ row, col, outcome }) => (outcome.kind === "trimmed" ? [valueWrite(named.tracked.id, row, col, outcome.text)] : []));
  const problems = writePlanned(state, named.tracked, writes, edit);
  if (problems.length > 0) return problems;
  const kept = outcomes.filter(({ outcome }) => outcome.kind === "kept").length;
  const why = "trimmed, they would read as a number, date or formula";
  state.changes.push(`trimmed the whitespace of ${writes.length} cell(s) of ${areaName(named.area, "")}${leftClause(kept, why)}`);
  return [];
}

/** A cell a split divides, and its parts. */
interface SplitCell {
  row: number;
  col: number;
  parts: string[];
}

/** How many cells right of the split cells, where their later parts land, held a value before. */
const overwrittenBy = (sheet: SpreadsheetSheet, splits: readonly SplitCell[]): number =>
  splits.reduce((count, { row, col, parts }) => count + parts.slice(1).filter((_, offset) => !isBlankStored(sheet.data[row]?.[col + 1 + offset])).length, 0);

function applySplit(state: EditState, range: string, delimiter: string, edit: number): string[] {
  const named = regionNamed(state, range);
  if (typeof named === "string") return [named];
  const { tracked, area } = named;
  if (area.left !== area.right) return [`"${cutText(range)}" covers more than one column, and Text to Columns splits one`];
  const outcomes = textCellsIn(tracked.sheet, area).map(({ row, col, text }) => ({ row, col, outcome: splitOutcome(text, delimiter) }));
  const splits = outcomes.flatMap(({ row, col, outcome }): SplitCell[] => (outcome.kind === "split" ? [{ row, col, parts: outcome.parts }] : []));
  const offGrid = splits.find(({ col, parts }) => col + parts.length > EXCEL_COLUMNS);
  if (offGrid !== undefined) return [`the parts of ${cellName(tracked.sheet.name, offGrid.row, offGrid.col, "")} run past Excel's last column`];
  const overwritten = overwrittenBy(tracked.sheet, splits);
  const writes = splits.flatMap(({ row, col, parts }) => parts.map((part, offset) => valueWrite(tracked.id, row, col + offset, part)));
  const problems = writePlanned(state, tracked, writes, edit);
  if (problems.length > 0) return problems;
  const whole = outcomes.filter(({ outcome }) => outcome.kind === "formulaPart").length;
  const done = `split ${splits.length} cell(s) of ${areaName(area, "")} at ${JSON.stringify(cutText(delimiter))}, overwriting ${overwritten} cell(s) to their right that held a value`;
  state.changes.push(`${done}${leftClause(whole, "a part would start with = and be entered as a formula")}`);
  return [];
}

type ReplaceEdit = Extract<WorkbookEdit, { op: "replace" }>;

/** The areas a replace searches: its range, its sheet, or every sheet; or why it names none. */
function replaceTargets(state: EditState, edit: ReplaceEdit): { tracked: TrackedSheet; area: CellArea }[] | string {
  if (edit.range !== null) {
    const named = regionNamed(state, edit.range);
    return typeof named === "string" ? named : [named];
  }
  if (edit.sheet === null) return state.sheets.map((tracked) => ({ tracked, area: wholeSheet(tracked) }));
  const tracked = sheetNamed(state, edit.sheet);
  return tracked === null ? `the workbook has no sheet named "${cutText(edit.sheet)}"` : [{ tracked, area: wholeSheet(tracked) }];
}

/** One cell's replace, where it is. */
interface PlacedReplace {
  tracked: TrackedSheet;
  row: number;
  col: number;
  outcome: CellReplace;
}

/** Whether the engine reads a formula written on a sheet (formulaReadable.ts), each formula tried once. */
function readableChecks(state: EditState): (sheet: string) => (formula: string) => boolean {
  const workbook = emptySheetsOf(sheetsOf(state));
  const known = new Map<string, boolean>();
  return (sheet) => (formula) => {
    const key = JSON.stringify([sheet, formula]);
    return known.get(key) ?? known.set(key, formulaReadable(formula, workbook, sheet)).get(key) ?? true;
  };
}

/** Each searched cell of `targets` with what the replace does to it. */
function replaceOutcomes(
  state: EditState,
  targets: readonly { tracked: TrackedSheet; area: CellArea }[],
  replacer: Replacer,
  edit: ReplaceEdit,
): PlacedReplace[] {
  const readableOn = readableChecks(state);
  return targets.flatMap(({ tracked, area }) =>
    cellsIn(tracked.sheet, area).flatMap(({ row, col, cell }) => {
      const searched = searchedCellOf(cellValueOf(cell));
      return searched === null ? [] : [{ tracked, row, col, outcome: cellReplace(searched, replacer, edit.options, readableOn(tracked.sheet.name)) }];
    }),
  );
}

/** The most cells a replace names as left alone; the rest are counted. */
const LISTED_LEFT = 5;

/** The cells a replace left as they were, named with the reason, a bounded number of them. */
function leftAlone(placed: readonly PlacedReplace[]): string {
  const refused = placed.flatMap(({ tracked, row, col, outcome }) =>
    outcome.kind === "refused" ? [`${cellName(tracked.sheet.name, row, col, "")} (${cutText(outcome.reason)})`] : [],
  );
  const more = refused.length > LISTED_LEFT ? ` and ${refused.length - LISTED_LEFT} more` : "";
  return refused.length === 0 ? "" : `; left ${refused.length} cell(s) as they were: ${refused.slice(0, LISTED_LEFT).join(", ")}${more}`;
}

const replaceScopeName = (edit: ReplaceEdit, targets: readonly { area: CellArea }[]): string => {
  if (edit.range !== null) return targets.map(({ area }) => areaName(area, "")).join("");
  return edit.sheet === null ? "every sheet" : `sheet "${cutText(targets[0]?.area.sheet ?? edit.sheet)}"`;
};

function applyReplace(state: EditState, edit: ReplaceEdit, index: number): string[] {
  const replacer = replacerOf(edit.find, edit.replacement, edit.options);
  if (typeof replacer === "string") return [replacer];
  const targets = replaceTargets(state, edit);
  if (typeof targets === "string") return [targets];
  const placed = replaceOutcomes(state, targets, replacer, edit);
  const problem = placed.find(({ outcome }) => outcome.kind === "problem")?.outcome;
  if (problem?.kind === "problem") return [problem.problem];
  const replaced = placed.flatMap((each) => (each.outcome.kind === "replaced" ? [{ ...each, outcome: each.outcome }] : []));
  const problems = targets.flatMap(({ tracked }) => {
    const writes = replaced.filter((each) => each.tracked === tracked).map(({ row, col, outcome }) => valueWrite(tracked.id, row, col, outcome.text));
    return writePlanned(state, tracked, writes, index);
  });
  if (problems.length > 0) return problems;
  const occurrences = replaced.reduce((count, { outcome }) => count + outcome.count, 0);
  const done = `replaced ${occurrences} occurrence(s) of ${JSON.stringify(cutText(edit.find))} in ${replaced.length} cell(s) of ${replaceScopeName(edit, targets)}`;
  state.changes.push(`${done}${leftAlone(placed)}`);
  return [];
}

function applyMoveSheet(state: EditState, sheetName: string, to: number, edit: number): string[] {
  const tracked = sheetNamed(state, sheetName);
  if (tracked === null) return [`the workbook has no sheet named "${cutText(sheetName)}"`];
  if (to >= state.sheets.length) return [`"index" is ${to}, past the last tab, which is ${state.sheets.length - 1} counting from 0`];
  const from = state.sheets.indexOf(tracked);
  if (from === to) return [];
  const others = state.sheets.filter((each) => each !== tracked);
  adopt(state, [...others.slice(0, to), tracked, ...others.slice(to)], withSheetMoved(sheetsOf(state), from, to));
  state.sheetChanges.set(tracked.id, edit);
  state.changes.push(`moved sheet "${cutText(tracked.sheet.name)}" to tab ${to + 1}`);
  return [];
}

function applyDuplicateSheet(state: EditState, sheetName: string, name: string): string[] {
  const tracked = sheetNamed(state, sheetName);
  if (tracked === null) return [`the workbook has no sheet named "${cutText(sheetName)}"`];
  const index = state.sheets.indexOf(tracked);
  const duplicated = withSheetDuplicated(sheetsOf(state), index, name);
  if (typeof duplicated === "string") return [duplicated];
  const copy: TrackedSheet = { id: state.nextId, sheet: duplicated.sheets[duplicated.index] ?? tracked.sheet };
  state.nextId += 1;
  const rewritten = formulasChanged([tracked.sheet], [copy.sheet]);
  adopt(state, [...state.sheets.slice(0, index + 1), copy, ...state.sheets.slice(index + 1)], duplicated.sheets);
  state.changes.push(`copied sheet "${cutText(sheetName)}" as "${cutText(name)}" after it, rewriting ${rewritten} formula(s) on the copy that named it`);
  return [];
}

/** A removal of duplicate rows that can run: the rows it moves, the order they land in, the rows it clears, the columns compared. */
interface RemovalPlan extends SortPlanned {
  tail: CellArea;
  compared: number[];
}

const columnsOf = (area: CellBlock): number[] => Array.from({ length: area.right - area.left + 1 }, (_, offset) => area.left + offset);

/** The removal of rows of `area` duplicating an earlier one in the `columns` compared (all when null), or why it cannot run. */
function removalPlan(state: EditState, { tracked, area }: { tracked: TrackedSheet; area: CellArea }, columns: number[] | null): RemovalPlan | string {
  const compared = columns ?? columnsOf(area);
  if (compared.some((col) => col < area.left || col > area.right)) return `"columns" names a column outside the range, which compares only its own`;
  const workbook = calculatedWorkbook(sheetsOf(state), state.functions);
  const index = state.sheets.indexOf(tracked);
  const within = movableRows(workbook, index, tracked.sheet, area);
  if (typeof within === "string") return within;
  const count = Math.max(0, within.bottom - within.top + 1);
  const rows = Array.from({ length: count }, (_, offset) => compared.map((col) => workbook.calculated[index]?.[within.top + offset]?.[col]));
  const kept = firstOfEach(rows);
  const tail = { sheet: area.sheet, top: within.top + kept.length, bottom: within.bottom, left: within.left, right: within.right };
  return { area: within, order: removalOrder(within.top, kept, count), tail, compared };
}

/** An earlier write on a row a removal takes out, as a conflict; null when none. */
function removalConflict(state: EditState, id: number, plan: RemovalPlan, edit: number): string | null {
  const removed = new Set(plan.order.slice(plan.tail.top - plan.area.top));
  const hit = [...state.writes.values()].find(
    ({ place }) => place.id === id && removed.has(place.row) && plan.area.left <= place.col && place.col <= plan.area.right,
  );
  if (hit === undefined) return null;
  const cell = cellName(nameOf(state, id), hit.place.row, hit.place.col, "");
  return `edits ${hit.edit + 1} and ${edit + 1} conflict: edit ${hit.edit + 1} writes ${cell} and edit ${edit + 1} removes its row as a duplicate`;
}

/** Clears the rows a removal left below the kept ones, their notes too; they count as cleared, not written. */
function clearRemoved(state: EditState, tracked: TrackedSheet, tail: CellArea, edit: number): void {
  if (tail.bottom < tail.top) return;
  blankArea(state, tracked, tail);
  if (tracked.sheet.notes !== undefined) tracked.sheet.notes = notesOutside(tracked.sheet.notes, tail);
  state.writes = new Map([...state.writes].filter(([, { place }]) => !(place.id === tracked.id && insideArea(tail, place))));
  state.clears.push({ id: tracked.id, area: tail, edit });
}

function applyRemoveDuplicates(state: EditState, range: string, columns: number[] | null, edit: number): string[] {
  const named = regionNamed(state, range);
  if (typeof named === "string") return [named];
  const plan = removalPlan(state, named, columns);
  if (typeof plan === "string") return [plan];
  const conflict = removalConflict(state, named.tracked.id, plan, edit);
  if (conflict !== null) return [conflict];
  moveRows(state, named.tracked, plan, edit);
  clearRemoved(state, named.tracked, plan.tail, edit);
  const removed = Math.max(0, plan.tail.bottom - plan.tail.top + 1);
  const compared = plan.compared.map((col) => indexToColumn(col)).join(", ");
  state.changes.push(`removed ${removed} duplicate row(s) from ${areaName(named.area, "")}, comparing ${compared} and keeping the first of each`);
  return [];
}

export const isHousekeepingEdit = (edit: WorkbookEdit): edit is HousekeepingEdit => isHousekeepingOp(edit.op);

/** Applies a housekeeping edit (housekeepingRequests.ts); the problems it found. */
export function applyHousekeeping(state: EditState, edit: HousekeepingEdit, index: number): string[] {
  if (edit.op === "replace") return applyReplace(state, edit, index);
  if (edit.op === "duplicateSheet") return applyDuplicateSheet(state, edit.sheet, edit.name);
  if (edit.op === "moveSheet") return applyMoveSheet(state, edit.sheet, edit.index, index);
  if (edit.op === "removeDuplicates") return applyRemoveDuplicates(state, edit.range, edit.columns, index);
  if (edit.op === "splitColumn") return applySplit(state, edit.range, edit.delimiter, index);
  return applyTrim(state, edit.range, index);
}
