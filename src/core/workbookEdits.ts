// A saved workbook with an agent's edits applied, in order: cells written or cleared, rows appended,
// sheets added, renamed or deleted, rows and columns inserted or deleted. All or nothing: when any edit cannot be applied, the problems are
// returned and no workbook, so a half-applied call never reaches the file. Pure.

import { EXCEL_COLUMNS, isAreaOnExcelGrid } from "agentcalc/internal/excelGrid";
import { sheetIndexMatching } from "agentcalc/internal/sheetNames";
import { cellName, areaName } from "./explainText";
import { formulaIn } from "./workbookCells";
import { isBlankStored } from "./blankStored";
import { parseRange } from "./rangeValues";
import { withSheetDeleted, withSheetDuplicated, withSheetMoved, withSheetRenamed } from "./sheetEdit";
import { arrayClearProblem, arrayWriteProblem, withArrayFormulasCleared } from "./arrayFormulaEdit";
import { sheetNameProblem } from "./sheetNameRules";
import { cutText } from "./cutText";
import { withAxisChange } from "./axisEdit";
import { fillProblem, filledCells } from "./fillEdit";
import { calculatedWorkbook } from "./workbookCells";
import { NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "agentcalc/internal/customFunctions";
import { sortedBlocks, sortedWrites, type SortKey } from "./sortEdit";
import { movableRows, sortPlan, sortedNotesOn, sortChange, type SortPlanned } from "./sortPlan";
import { axisRangeOf, wholeLinesBlock, wholeLinesOf } from "./axisRange";
import { trimOutcome } from "./textTrim";
import { splitOutcome } from "./textSplit";
import { cellReplace, replacerOf, searchedCellOf, type CellReplace, type Replacer } from "./findReplace";
import { emptySheetsOf, formulaReadable } from "./formulaReadable";
import { firstOfEach, notesOutside, removalOrder } from "./duplicateRemoval";
import { isHousekeepingOp, type HousekeepingEdit } from "./housekeepingRequests";
import { appendGrowth, rowInsertGrowth, type TableGrowth } from "./tableGrowth";
import { sheetObjectChangePhrase, withSheetObjects, type SheetObjectChange } from "./sheetObjectEdit";
import { pasteSpillProblem, pastedCells, type PasteSource } from "./pasteValuesEdit";
import { filteredEngineSheetsOf } from "./filteredEngineSheets";
import { destinationOf, withBlockMoved, type CellMovePlan } from "./cellMoveEdit";
import { calculateSheet } from "agentcalc/internal/index";
import { calculateWith } from "agentcalc/internal/customFunctions";
import { formulasRewritten, movedArea, movedPlace } from "./axisEditTracking";
import { indexToColumn } from "agentcalc/internal/parser";
import { writtenSheetPrefix } from "agentcalc/internal/sheetNames";
import type { SheetAxisChange } from "agentcalc/internal/referenceShift";
import type { SheetOrigin } from "./editOrigins";
import { AXIS_OPS, groupAxisOf, isGroupOp, type AxisOp, type CellWrite, type GroupOp, type RowsWrite, type WorkbookEdit } from "./editRequests";
import { groupedEntries, type OutlineAxis } from "./outlineGroup";
import { isShown } from "./sheetVisibility";
import { readSheetLayout } from "./sheetLayout";
import type { CellArea } from "./errorOrigins";
import type { CellBlock } from "./cellBlocks";
import type { SpreadsheetCellValue, SpreadsheetSheet, StorableCell } from "./types";

/** A cell of the edited workbook, by its sheet's final name; rows and columns 0-based. */
export interface EditedCell {
  sheet: string;
  row: number;
  col: number;
}

/** What the edits did, for the reply. */
export interface WorkbookEditResult {
  sheets: SpreadsheetSheet[];
  /** The cells written, in reading order of the edited workbook. */
  written: EditedCell[];
  /** The cells a clear blanked that held something, in reading order. */
  cleared: EditedCell[];
  /** One phrase per edit that was not a cell write: `cleared Data!B2:D4`, `added sheet "Q2"`. */
  changes: string[];
  /** The workbook as it was before the edits. */
  before: SpreadsheetSheet[];
  /** Where each sheet of `sheets` came from in `before`. */
  origins: SheetOrigin[];
}

export type WorkbookEditOutcome = ({ ok: true } & WorkbookEditResult) | { ok: false; problems: string[] };

/** A sheet while the edits run, known by an id that survives a rename. */
interface TrackedSheet {
  id: number;
  sheet: SpreadsheetSheet;
}

/** A place on a tracked sheet. */
interface TrackedPlace {
  id: number;
  row: number;
  col: number;
}

interface EditState {
  sheets: TrackedSheet[];
  /** The workbook's own functions, for the values a sort reads. */
  functions: CustomFunctionSet;
  nextId: number;
  /** Which edit wrote each cell, by `id:row:col`. */
  writes: Map<string, { place: TrackedPlace; edit: number }>;
  clears: { id: number; area: CellArea; edit: number }[];
  /** Which edit set each sheet object, by `id:field`. */
  objectSets: Map<string, number>;
  /** Which edit last renamed each sheet, set its objects, or inserted or deleted its rows or columns, by id. */
  sheetChanges: Map<number, number>;
  /** The rows and columns inserted or deleted on each sheet, in order, by id. */
  axisChanges: Map<number, SheetAxisChange[]>;
  cleared: TrackedPlace[];
  changes: string[];
}

const placeKey = ({ id, row, col }: TrackedPlace): string => `${id}:${row}:${col}`;

const editLabel = (edit: WorkbookEdit, index: number): string => `edit ${index + 1} (${edit.op})`;

const nameOf = (state: EditState, id: number): string => state.sheets.find((tracked) => tracked.id === id)?.sheet.name ?? "";

/** The tracked sheet a written name names; no name is the first sheet. */
function sheetNamed(state: EditState, written: string | null): TrackedSheet | null {
  if (written === null) return state.sheets[0] ?? null;
  const index = sheetIndexMatching(
    state.sheets.map((tracked) => tracked.sheet.name),
    written,
  );
  return state.sheets[index] ?? null;
}

/** The sheet and area a written range names, or the reason it names none. */
function areaNamed(state: EditState, written: string): { tracked: TrackedSheet; area: CellArea } | string {
  const place = parseRange(written.trim());
  if (place === null) return `"${cutText(written)}" is not a cell or range such as Data!B2 or Data!B2:D9`;
  const corners = { startRow: place.startRow + 1, endRow: place.endRow + 1, startCol: place.startCol, endCol: place.endCol };
  if (!isAreaOnExcelGrid(corners)) return `"${cutText(written)}" lies past Excel's grid (rows 1 to 1048576, columns A to XFD)`;
  const tracked = sheetNamed(state, place.sheetName);
  if (tracked === null) return `the workbook has no sheet named "${cutText(place.sheetName ?? "")}"`;
  return { tracked, area: { sheet: tracked.sheet.name, top: place.startRow, bottom: place.endRow, left: place.startCol, right: place.endCol } };
}

const cellValueOf = (cell: StorableCell | undefined): SpreadsheetCellValue | undefined => {
  if (cell === null || cell === undefined) return undefined;
  if (typeof cell !== "object") return cell;
  return cell.v ?? undefined;
};

const formatOf = (cell: StorableCell | undefined): string | undefined => (cell !== null && typeof cell === "object" ? cell.f : undefined);

const styleOf = (cell: StorableCell | undefined): unknown => (cell !== null && typeof cell === "object" ? cell.s : undefined);

/** The cell after a write: what the write gives, and the cell's own value, format or style where it gives none; `"s": null` removes the style. */
export function writtenCell(existing: StorableCell | undefined, write: CellWrite): StorableCell {
  const v = write.v ?? cellValueOf(existing);
  const f = write.f ?? formatOf(existing);
  const s = Object.hasOwn(write, "s") ? write.s : styleOf(existing);
  const cell = { ...(v === undefined ? {} : { v }), ...(f === undefined ? {} : { f }), ...(s === undefined || s === null ? {} : { s }) };
  return Object.keys(cell).length === 0 ? null : cell;
}

/** The sheet's row `row`, grown with empty rows and blank cells so that `col` is on it. */
function rowReaching(sheet: SpreadsheetSheet, row: number, col: number): StorableCell[] {
  const missingRows = Math.max(0, row + 1 - sheet.data.length);
  // Pushed one by one: spreading a million new rows into one push overflows the call stack.
  Array.from({ length: missingRows }, (): StorableCell[] => []).forEach((empty) => sheet.data.push(empty));
  // A row a sparse caller left out is attached, so the write lands in the sheet.
  const cells = sheet.data[row] ?? [];
  sheet.data[row] = cells;
  Array.from({ length: Math.max(0, col + 1 - cells.length) }, (): StorableCell => null).forEach((blank) => cells.push(blank));
  return cells;
}

/** The conflict a write of `place` by edit `edit` makes with an earlier edit, or null. */
function writeConflict(state: EditState, place: TrackedPlace, edit: number): string | null {
  const earlier = state.writes.get(placeKey(place))?.edit;
  const clear = state.clears.find(({ id, area }) => id === place.id && insideArea(area, place));
  const other = earlier ?? clear?.edit;
  if (other === undefined || other === edit) return null;
  const how = earlier === undefined ? "clears" : "writes";
  return `edits ${other + 1} and ${edit + 1} conflict: edit ${other + 1} ${how} ${cellName(nameOf(state, place.id), place.row, place.col, "")} and edit ${edit + 1} writes it too`;
}

const insideArea = (area: CellBlock, { row, col }: { row: number; col: number }): boolean =>
  area.top <= row && row <= area.bottom && area.left <= col && col <= area.right;

/** One cell a write edit puts on a tracked sheet: what was asked of it, and the cell it becomes from the one there. */
interface PlannedWrite {
  place: TrackedPlace;
  asked: CellWrite;
  cellAfter: (existing: StorableCell | undefined) => StorableCell;
}

/** Makes the writes, all or none: the problems they would cause instead, each a part of an array formula or a conflict. */
function writePlanned(state: EditState, tracked: TrackedSheet, writes: readonly PlannedWrite[], edit: number): string[] {
  const problems = writes.flatMap(({ place, asked }) => {
    const arrayProblem = arrayWriteProblem(tracked.sheet.arrayFormulas, place.row, place.col, asked);
    const placed = arrayProblem === null ? null : `${cellName(tracked.sheet.name, place.row, place.col, "")}: ${arrayProblem}`;
    return placed ?? writeConflict(state, place, edit) ?? [];
  });
  if (problems.length > 0) return problems;
  writes.forEach(({ place, cellAfter }) => {
    const cells = rowReaching(tracked.sheet, place.row, place.col);
    cells[place.col] = cellAfter(cells[place.col]);
    state.writes.set(placeKey(place), { place, edit });
  });
  return [];
}

/** Writes `rows` with its top-left at `row`, `col` of the tracked sheet; the problems it found instead. */
function writeRows(state: EditState, tracked: TrackedSheet, at: { row: number; col: number }, rows: RowsWrite, edit: number): string[] {
  const writes = rows.flatMap((cells, rowOffset) =>
    cells.flatMap((write, colOffset) =>
      write === null
        ? []
        : [
            {
              place: { id: tracked.id, row: at.row + rowOffset, col: at.col + colOffset },
              asked: write,
              cellAfter: (existing: StorableCell | undefined) => writtenCell(existing, write),
            },
          ],
    ),
  );
  return writePlanned(state, tracked, writes, edit);
}

/** The widest row of a block, and its height. */
const blockSize = (rows: RowsWrite): { height: number; width: number } => ({
  height: rows.length,
  width: rows.reduce((widest, row) => Math.max(widest, row.length), 0),
});

/** Whether a block with its top-left at `row`, `col` stays on Excel's grid. */
function blockOnGrid(row: number, col: number, rows: RowsWrite): boolean {
  const { height, width } = blockSize(rows);
  return isAreaOnExcelGrid({ startRow: row + 1, endRow: row + Math.max(height, 1), startCol: col, endCol: col + Math.max(width, 1) - 1 });
}

/** A `set` or `setRows`: a block written from one cell. */
function applyWriteAt(state: EditState, cell: string, rows: RowsWrite, edit: number): string[] {
  const named = areaNamed(state, cell);
  if (typeof named === "string") return [named];
  const { tracked, area } = named;
  if (area.top !== area.bottom || area.left !== area.right) return [`"${cutText(cell)}" is a range; name the one cell the rows start at`];
  if (!blockOnGrid(area.top, area.left, rows)) return [`the rows written from "${cutText(cell)}" run past Excel's grid`];
  return writeRows(state, tracked, { row: area.top, col: area.left }, rows, edit);
}

/** A fill: the `from` block copied across `range` (fillEdit.ts), each copy replacing the cell it lands on. */
function applyFill(state: EditState, from: string, range: string, edit: number): string[] {
  const [source, target] = [areaNamed(state, from), areaNamed(state, range)];
  if (typeof source === "string" || typeof target === "string") return [source, target].filter((named): named is string => typeof named === "string");
  const problem = fillProblem(source.area, target.area);
  if (problem !== null) return [problem];
  const plan = { from: source.area, range: target.area, sameSheet: source.tracked === target.tracked };
  const cells = filledCells({ ...plan, source: source.tracked.sheet.data, target: target.tracked.sheet.data });
  const writes = cells.map(({ row, col, cell }) => ({
    place: { id: target.tracked.id, row, col },
    asked: { v: cellValueOf(cell) ?? "" },
    cellAfter: () => cell,
  }));
  const problems = writePlanned(state, target.tracked, writes, edit);
  if (problems.length === 0) state.changes.push(`filled ${areaName(target.area, "")} from ${areaName(source.area, "")}`);
  return problems;
}

/** Moves the call's own record of written and cleared cells on sheet `id` with the sorted rows of `area`. */
function followSort(state: EditState, id: number, area: CellBlock, order: readonly number[]): void {
  const landing = new Map(order.map((source, index) => [source, area.top + index]));
  const moved = (place: TrackedPlace): TrackedPlace =>
    place.id === id && insideArea(area, place) ? { ...place, row: landing.get(place.row) ?? place.row } : place;
  state.writes = new Map([...state.writes.values()].map((entry) => [placeKey(moved(entry.place)), { ...entry, place: moved(entry.place) }]));
  state.cleared = state.cleared.map(moved);
  state.clears = state.clears.flatMap((clear) =>
    clear.id === id
      ? sortedBlocks(clear.area, area, order).map(({ top, left, bottom, right }) => ({
          id,
          area: { sheet: clear.area.sheet, top, left, bottom, right },
          edit: clear.edit,
        }))
      : [clear],
  );
}

/** A sort: the rows of `range` reordered by `keys` (sortEdit.ts), their notes along; the cells it changed count as written. */
function applySort(state: EditState, range: string, keys: SortKey[], edit: number): string[] {
  const named = areaNamed(state, range);
  if (typeof named === "string") return [named];
  const { tracked } = named;
  const workbook = calculatedWorkbook(sheetsOf(state), state.functions);
  const plan = sortPlan(workbook, state.sheets.indexOf(tracked), named.area, keys);
  if (typeof plan === "string") return [plan];
  moveRows(state, tracked, plan, edit);
  state.changes.push(sortChange(named.area, keys));
  return [];
}

/** Lands the rows of `plan.area` in `plan.order`, as a sort moves them, notes along; the cells it changed count as written. */
function moveRows(state: EditState, tracked: TrackedSheet, plan: SortPlanned, edit: number): void {
  const writes = sortedWrites(tracked.sheet.data, plan.area, plan.order);
  writes.forEach(({ row, col, cell }) => {
    rowReaching(tracked.sheet, row, col)[col] = cell;
  });
  sortedNotesOn(tracked.sheet, plan);
  followSort(state, tracked.id, plan.area, plan.order);
  writes.forEach(({ row, col }) => state.writes.set(placeKey({ id: tracked.id, row, col }), { place: { id: tracked.id, row, col }, edit }));
}

/** Sheet `index` of the workbook as the edits have left it, calculated raw and as shown, for a paste of its values. */
function pasteSourceOf(state: EditState, index: number): PasteSource {
  const sheets = sheetsOf(state);
  const engineSheets = filteredEngineSheetsOf(sheets, state.functions);
  const target = engineSheets[index];
  const preferDDMMYYYY = target?.preferDDMMYYYY ?? false;
  const calculate = (skipFormatting: boolean) =>
    target === undefined
      ? { data: [], spills: [] }
      : calculateWith(state.functions, () => calculateSheet(target, engineSheets, { skipFormatting, preferDDMMYYYY }));
  const raw = calculate(true);
  return { stored: sheets[index]?.data ?? [], values: raw.data, shown: calculate(false).data, spills: raw.spills ?? [], preferDDMMYYYY };
}

/** A pasteValues: each formula of `range`, and each cell an answer spills into, replaced by its value (pasteValuesEdit.ts). */
function applyPasteValues(state: EditState, range: string, edit: number): string[] {
  const named = areaNamed(state, range);
  if (typeof named === "string") return [named];
  const { tracked, area } = named;
  const source = pasteSourceOf(state, state.sheets.indexOf(tracked));
  const problem = arrayClearProblem(tracked.sheet.arrayFormulas, area, "paste the whole range or none of it") ?? pasteSpillProblem(source.spills, area);
  if (problem !== null) return [problem];
  const pasted = pastedCells(source, area);
  const writes = pasted.map(({ row, col, cell }) => ({ place: { id: tracked.id, row, col }, asked: { v: cellValueOf(cell) ?? "" }, cellAfter: () => cell }));
  // Dropped before the writes so they land as values; when a write conflicts the whole call is refused, so none is kept.
  keepArrayFormulasOutside(tracked.sheet, area);
  const problems = writePlanned(state, tracked, writes, edit);
  if (problems.length > 0) return problems;
  state.changes.push(`pasted values over ${areaName(area, "")}, replacing ${pasted.length} formula or spilled cell(s) with what they calculated to`);
  return [];
}

/** Where a move's `to` puts the block of `area`: one cell, or a range of the block's size, by its top-left; else why not. */
function moveTarget(state: EditState, to: string, area: CellBlock): { tracked: TrackedSheet; top: number; left: number } | string {
  const named = areaNamed(state, to);
  if (typeof named === "string") return named;
  const [height, width] = [named.area.bottom - named.area.top, named.area.right - named.area.left];
  const fits = (height === 0 && width === 0) || (height === area.bottom - area.top && width === area.right - area.left);
  if (!fits) return `"${cutText(to)}" is not where the block lands: give the one cell its top-left goes to, such as Archive!E1`;
  return { tracked: named.tracked, top: named.area.top, left: named.area.left };
}

const blocksOverlap = (a: CellBlock, b: CellBlock): boolean => a.top <= b.bottom && b.top <= a.bottom && a.left <= b.right && b.left <= a.right;

/** An earlier edit's write or clear on cells a move takes or replaces (`areas`, by sheet id), as a conflict; null when none. */
function moveConflict(state: EditState, areas: readonly { id: number; area: CellBlock }[], edit: number): string | null {
  const touches = (id: number, block: CellBlock): boolean => areas.some((taken) => taken.id === id && blocksOverlap(taken.area, block));
  const hit = [...state.writes.values()].find(({ place }) => touches(place.id, { top: place.row, left: place.col, bottom: place.row, right: place.col }));
  if (hit !== undefined)
    return `edits ${hit.edit + 1} and ${edit + 1} conflict: edit ${hit.edit + 1} writes ${cellName(nameOf(state, hit.place.id), hit.place.row, hit.place.col, "")} and edit ${edit + 1} moves over it`;
  const clear = state.clears.find(({ id, area }) => touches(id, area));
  return clear === undefined
    ? null
    : `edits ${clear.edit + 1} and ${edit + 1} conflict: edit ${clear.edit + 1} clears ${areaName(clear.area, "")} and edit ${edit + 1} moves over it`;
}

const holdsSomething = (cell: StorableCell | undefined): boolean =>
  cell !== null && cell !== undefined && (!isBlankStored(cell) || formatOf(cell) !== undefined || styleOf(cell) !== undefined);

/** Records the source cells a move emptied that held something, and are not where the block landed, as cleared. */
function recordEmptied(state: EditState, plan: CellMovePlan, ids: { from: number; to: number }, sourceBefore: SpreadsheetSheet | undefined): void {
  const destination = destinationOf(plan);
  sourceBefore?.data.slice(plan.area.top, plan.area.bottom + 1).forEach((cells, offset) =>
    cells.slice(plan.area.left, plan.area.right + 1).forEach((cell, colOffset) => {
      const place = { id: ids.from, row: plan.area.top + offset, col: plan.area.left + colOffset };
      if (holdsSomething(cell) && !(ids.from === ids.to && insideArea(destination, place))) state.cleared.push(place);
    }),
  );
}

/** Records a move's cells: those it filled at the destination as written, and both rectangles as taken, so a later
 *  write to a cell it emptied or replaced, blank or not, is a conflict. */
function recordMove(state: EditState, plan: CellMovePlan, ids: { from: number; to: number }, edit: number): void {
  const destination = destinationOf(plan);
  const target = state.sheets.find((tracked) => tracked.id === ids.to)?.sheet;
  target?.data.slice(destination.top, destination.bottom + 1).forEach((cells, offset) =>
    cells.slice(destination.left, destination.right + 1).forEach((cell, colOffset) => {
      const place = { id: ids.to, row: destination.top + offset, col: destination.left + colOffset };
      if (cell !== null) state.writes.set(placeKey(place), { place, edit });
    }),
  );
  state.clears.push({ id: ids.from, area: { sheet: nameOf(state, ids.from), ...plan.area }, edit });
  state.clears.push({ id: ids.to, area: { sheet: nameOf(state, ids.to), ...destination }, edit });
}

/** Each sheet's answers that spill over more than one cell, as the edits have left the workbook. */
const multiCellSpills = (state: EditState): CellBlock[][] =>
  calculatedWorkbook(sheetsOf(state), state.functions).spills.map((areas) =>
    areas.map(({ area }) => area).filter((area) => area.bottom > area.top || area.right > area.left),
  );

/** A move resolved against the workbook: where the block comes from and lands, and the ids of both sheets. */
interface MovePlanned {
  plan: CellMovePlan;
  ids: { from: number; to: number };
  sourceName: string;
  targetName: string;
}

/** The plan for moving `range` to `to`, or why it names no place. */
function plannedMove(state: EditState, range: string, to: string): MovePlanned | string {
  const source = areaNamed(state, range);
  if (typeof source === "string") return source;
  const target = moveTarget(state, to, source.area);
  if (typeof target === "string") return target;
  const plan = { from: state.sheets.indexOf(source.tracked), area: source.area, to: state.sheets.indexOf(target.tracked), top: target.top, left: target.left };
  return { plan, ids: { from: source.tracked.id, to: target.tracked.id }, sourceName: areaName(source.area, ""), targetName: target.tracked.sheet.name };
}

/** A move: the block cut and pasted, every reference to it following (cellMoveEdit.ts). */
function applyMove(state: EditState, range: string, to: string, edit: number): string[] {
  const planned = plannedMove(state, range, to);
  if (typeof planned === "string") return [planned];
  const { plan, ids } = planned;
  const taken = [
    { id: ids.from, area: plan.area },
    { id: ids.to, area: destinationOf(plan) },
  ];
  const conflict = moveConflict(state, taken, edit);
  if (conflict !== null) return [conflict];
  const sheets = sheetsOf(state);
  const after = withBlockMoved(sheets, plan, multiCellSpills(state));
  if (typeof after === "string") return [after];
  adopt(state, state.sheets, after);
  recordEmptied(state, plan, ids, sheets[plan.from]);
  recordMove(state, plan, ids, edit);
  state.changes.push(`moved ${planned.sourceName} to ${areaName({ ...destinationOf(plan), sheet: planned.targetName }, "")}`);
  return [];
}

/** The row below the last one holding a value, where appended rows start. */
const rowAfterValues = (sheet: SpreadsheetSheet): number =>
  sheet.data.reduce((after, row, index) => (row.some((cell) => !isBlankStored(cell)) ? index + 1 : after), 0);

/** Puts what a table's growth changes on the tracked sheet (tableGrowth.ts); its fills are not the call's own writes, so a
 *  later edit may still write those cells. */
/** The number format and style a filled cell takes from the cell its formula is copied from, where it has none of its own. */
function dressFrom(source: StorableCell | undefined, target: StorableCell | undefined): CellWrite {
  const [format, style] = [formatOf(source), styleOf(source)];
  return {
    ...(formatOf(target) === undefined && format !== undefined ? { f: format } : {}),
    ...(styleOf(target) === undefined && style !== undefined ? { s: style } : {}),
  };
}

function applyTableGrowth(state: EditState, tracked: TrackedSheet, growth: TableGrowth): void {
  if (growth.tables !== null) tracked.sheet.tables = growth.tables;
  growth.fills.forEach(({ row, col, formula, from }) => {
    const source = tracked.sheet.data[from.row]?.[from.col];
    const cells = rowReaching(tracked.sheet, row, col);
    cells[col] = writtenCell(cells[col], { v: formula, ...dressFrom(source, cells[col]) });
  });
  state.changes.push(...growth.changes);
}

function applyAppend(state: EditState, sheetName: string, rows: RowsWrite, edit: number): string[] {
  const tracked = sheetNamed(state, sheetName);
  if (tracked === null) return [`the workbook has no sheet named "${cutText(sheetName)}"`];
  const row = rowAfterValues(tracked.sheet);
  if (!blockOnGrid(row, 0, rows)) return [`the rows appended to "${cutText(sheetName)}" run past Excel's grid`];
  const problems = writeRows(state, tracked, { row, col: 0 }, rows, edit);
  if (problems.length === 0) applyTableGrowth(state, tracked, appendGrowth(sheetsOf(state), state.sheets.indexOf(tracked), row, rows.length));
  return problems;
}

/** The earlier write a clear of `area` on sheet `id` by edit `edit` conflicts with, as a sentence, or null. */
function clearConflict(state: EditState, id: number, area: CellArea, edit: number): string | null {
  const hit = [...state.writes.values()].find(({ place }) => place.id === id && insideArea(area, place));
  if (hit === undefined) return null;
  const cell = cellName(nameOf(state, id), hit.place.row, hit.place.col, "");
  return `edits ${hit.edit + 1} and ${edit + 1} conflict: edit ${hit.edit + 1} writes ${cell} and edit ${edit + 1} clears it`;
}

/** Blanks the cells of the area that are on the sheet's data, noting those that held something. */
function blankArea(state: EditState, tracked: TrackedSheet, area: CellArea): void {
  tracked.sheet.data.slice(area.top, area.bottom + 1).forEach((cells, offset) => {
    const row = area.top + offset;
    cells.slice(area.left, area.right + 1).forEach((cell, colOffset) => {
      if (cell === null) return;
      if (!isBlankStored(cell) || formatOf(cell) !== undefined || styleOf(cell) !== undefined)
        state.cleared.push({ id: tracked.id, row, col: area.left + colOffset });
      cells[area.left + colOffset] = null;
    });
  });
}

/** Drops the array formulas a clear of `area` covers whole; a sheet left with none loses the field. */
function keepArrayFormulasOutside(sheet: SpreadsheetSheet, area: CellArea): void {
  if (sheet.arrayFormulas === undefined) return;
  const kept = withArrayFormulasCleared(sheet.arrayFormulas, area);
  if (kept.length > 0) sheet.arrayFormulas = kept;
  else delete sheet.arrayFormulas;
}

function applyClear(state: EditState, range: string, edit: number): string[] {
  const named = areaNamed(state, range);
  if (typeof named === "string") return [named];
  const conflict = clearConflict(state, named.tracked.id, named.area, edit) ?? arrayClearProblem(named.tracked.sheet.arrayFormulas, named.area);
  if (conflict !== null) return [conflict];
  blankArea(state, named.tracked, named.area);
  keepArrayFormulasOutside(named.tracked.sheet, named.area);
  state.clears.push({ id: named.tracked.id, area: named.area, edit });
  state.changes.push(`cleared ${areaName(named.area, "")}`);
  return [];
}

function applyAddSheet(state: EditState, name: string, rows: RowsWrite, edit: number): string[] {
  const problem = sheetNameProblem(
    name,
    sheetsOf(state).map((sheet) => sheet.name),
  );
  if (problem !== null) return [problem];
  if (!blockOnGrid(0, 0, rows)) return [`the rows of sheet "${cutText(name)}" run past Excel's grid`];
  const tracked: TrackedSheet = { id: state.nextId, sheet: { name, data: [[]] } };
  state.nextId += 1;
  state.sheets.push(tracked);
  state.changes.push(`added sheet "${cutText(name)}"`);
  return writeRows(state, tracked, { row: 0, col: 0 }, rows, edit);
}

const sheetsOf = (state: EditState): SpreadsheetSheet[] => state.sheets.map((tracked) => tracked.sheet);

/** How many cells hold a formula in `before` that is written differently in `after`, sheet for sheet. */
const formulasChanged = (before: SpreadsheetSheet[], after: SpreadsheetSheet[]): number =>
  before.reduce(
    (count, sheet, index) =>
      count +
      sheet.data.reduce(
        (inRow, cells, row) =>
          inRow + cells.filter((cell, col) => formulaIn(cell) !== null && formulaIn(cell) !== formulaIn(after[index]?.data[row]?.[col] ?? null)).length,
        0,
      ),
    0,
  );

/** Puts the workbook a sheet change gave back on the tracked sheets `kept`, sheet for sheet in tab order. */
function adopt(state: EditState, kept: TrackedSheet[], next: SpreadsheetSheet[]): void {
  state.sheets = kept.map((tracked, index) => ({ id: tracked.id, sheet: next[index] ?? tracked.sheet }));
}

function applyRename(state: EditState, sheetName: string, name: string, edit: number): string[] {
  const tracked = sheetNamed(state, sheetName);
  if (tracked === null) return [`the workbook has no sheet named "${cutText(sheetName)}"`];
  // The very same name changes nothing, as the tab bar's rename has it, so it touches no sheet.
  if (tracked.sheet.name === name) return [];
  const before = sheetsOf(state);
  const renamed = withSheetRenamed(before, before.indexOf(tracked.sheet), name);
  if (typeof renamed === "string") return [renamed];
  adopt(state, state.sheets, renamed);
  state.sheetChanges.set(tracked.id, edit);
  state.changes.push(
    `renamed sheet "${cutText(tracked.sheet.name)}" to "${cutText(name)}", rewriting ${formulasChanged(before, renamed)} formula(s) that named it`,
  );
  return [];
}

/** The earlier write, clear or rename of sheet `id`, as a sentence, when edit `edit` deletes it; or null. */
function deleteConflict(state: EditState, id: number, edit: number): string | null {
  const written = [...state.writes.values()].find(({ place }) => place.id === id)?.edit;
  const other = written ?? state.clears.find((clear) => clear.id === id)?.edit ?? state.sheetChanges.get(id);
  return other === undefined
    ? null
    : `edits ${other + 1} and ${edit + 1} conflict: edit ${other + 1} changes sheet "${cutText(nameOf(state, id))}" and edit ${edit + 1} deletes it`;
}

function applyDelete(state: EditState, sheetName: string, edit: number): string[] {
  const tracked = sheetNamed(state, sheetName);
  if (tracked === null) return [`the workbook has no sheet named "${cutText(sheetName)}"`];
  if (state.sheets.length === 1) return [`"${cutText(tracked.sheet.name)}" is the workbook's only sheet, and a workbook needs one`];
  if (isLastShown(state, tracked)) return [`"${cutText(tracked.sheet.name)}" is the workbook's last shown sheet; show another first, as Excel keeps one shown`];
  const conflict = deleteConflict(state, tracked.id, edit);
  if (conflict !== null) return [conflict];
  const kept = state.sheets.filter((each) => each.id !== tracked.id);
  const remaining = withSheetDeleted(sheetsOf(state), state.sheets.indexOf(tracked));
  if (typeof remaining === "string") return [remaining];
  const turned = formulasChanged(
    kept.map((each) => each.sheet),
    remaining,
  );
  adopt(state, kept, remaining);
  state.changes.push(`deleted sheet "${cutText(tracked.sheet.name)}", turning ${turned} formula(s) that named it to #REF!`);
  return [];
}

/** The earlier setSheet that set one of `change`'s fields on sheet `id`, as a sentence, or null. */
function objectConflict(state: EditState, id: number, change: SheetObjectChange, edit: number): string | null {
  const field = Object.keys(change).find((key) => state.objectSets.has(`${id}:${key}`));
  const other = field === undefined ? undefined : state.objectSets.get(`${id}:${field}`);
  if (field === undefined || other === undefined) return null;
  return `edits ${other + 1} and ${edit + 1} conflict: both set ${field} on sheet "${cutText(nameOf(state, id))}"`;
}

/** A setSheet: the sheet's objects replaced or removed as given (sheetObjectEdit.ts). */
function applySetSheet(state: EditState, sheetName: string, change: SheetObjectChange, edit: number): string[] {
  const tracked = sheetNamed(state, sheetName);
  if (tracked === null) return [`the workbook has no sheet named "${cutText(sheetName)}"`];
  const conflict = objectConflict(state, tracked.id, change, edit);
  if (conflict !== null) return [conflict];
  const changed = withSheetObjects(tracked.sheet, change);
  if (!isShown(changed) && isLastShown(state, tracked))
    return [`"${cutText(tracked.sheet.name)}" is the workbook's last shown sheet, and Excel keeps one shown`];
  tracked.sheet = changed;
  Object.keys(change).forEach((field) => state.objectSets.set(`${tracked.id}:${field}`, edit));
  state.sheetChanges.set(tracked.id, edit);
  state.changes.push(sheetObjectChangePhrase(tracked.sheet.name, change));
  return [];
}

/** Whether `tracked` is shown and no other sheet of the workbook is. */
const isLastShown = (state: EditState, tracked: TrackedSheet): boolean =>
  isShown(tracked.sheet) && !state.sheets.some((each) => each !== tracked && isShown(each.sheet));

const isGroupEdit = (edit: WorkbookEdit): edit is { op: GroupOp; range: string } => isGroupOp(edit.op);

/** `sheet` with `entries` after its own `rows` or `columns` entries, so they set the level over them. */
function withOutlineEntries(sheet: SpreadsheetSheet, axis: OutlineAxis, entries: Record<string, unknown>[]): SpreadsheetSheet | string {
  const written = axis === "row" ? sheet.rows : sheet.columns;
  if (written !== undefined && !Array.isArray(written)) return `the sheet's ${axis}s are not a list of entries to add a group to`;
  const listed: unknown[] = [...(written ?? []), ...entries];
  return axis === "row" ? { ...sheet, rows: listed } : { ...sheet, columns: listed };
}

/** A groupRows or groupColumns: each row or column of the range one outline level deeper (outlineGroup.ts). */
function applyGroup(state: EditState, edit: { op: GroupOp; range: string }, index: number): string[] {
  const axis = groupAxisOf(edit.op);
  const lines = axisRangeOf(edit.range, axis);
  if (typeof lines === "string") return [lines];
  const tracked = sheetNamed(state, lines.sheet);
  if (tracked === null) return [`the workbook has no sheet named "${cutText(lines.sheet ?? "")}"`];
  const layout = readSheetLayout(tracked.sheet).layout;
  const entries = groupedEntries(axis === "row" ? layout.rows : layout.columns, lines.at - 1, lines.at + lines.count - 2, axis);
  const grouped = typeof entries === "string" ? entries : withOutlineEntries(tracked.sheet, axis, entries);
  if (typeof grouped === "string") return [grouped];
  tracked.sheet = grouped;
  state.sheetChanges.set(tracked.id, index);
  state.changes.push(`grouped ${axis}s ${cutText(edit.range)} one outline level deeper`);
  return [];
}

/** The rows or columns a change covers, as Excel names them: `Data!5:7`, `'Q 1'!B:C`. */
function axisLabel(change: SheetAxisChange): string {
  const [first, last] = [change.at, change.at + change.count - 1];
  const named = change.axis === "row" ? [first, last].map(String) : [first, last].map((column) => indexToColumn(column - 1));
  return `${writtenSheetPrefix([cutText(change.sheet)])}${named.join(":")}`;
}

/** The earlier write a delete of `change` on sheet `id` by edit `edit` removes, as a sentence, or null. */
function axisDeleteConflict(state: EditState, id: number, change: SheetAxisChange, edit: number): string | null {
  if (change.kind !== "delete") return null;
  const hit = [...state.writes.values()].find(({ place }) => place.id === id && movedPlace(place, change) === null);
  if (hit === undefined) return null;
  const cell = cellName(nameOf(state, id), hit.place.row, hit.place.col, "");
  return `edits ${hit.edit + 1} and ${edit + 1} conflict: edit ${hit.edit + 1} writes ${cell} and edit ${edit + 1} deletes it`;
}

/** Moves the call's own record of written and cleared cells on sheet `id` with `change`. */
function followAxisChange(state: EditState, id: number, change: SheetAxisChange): void {
  const writes = [...state.writes.values()].flatMap((entry) => {
    const place = entry.place.id === id ? movedPlace(entry.place, change) : entry.place;
    return place === null ? [] : [{ ...entry, place }];
  });
  state.writes = new Map(writes.map((entry) => [placeKey(entry.place), entry]));
  state.clears = state.clears.flatMap((clear) => (clear.id === id ? movedArea(clear.area, change).map((area) => ({ id, area, edit: clear.edit })) : [clear]));
  state.cleared = state.cleared.flatMap((place) => (place.id === id ? (movedPlace(place, change) ?? []) : [place]));
}

/** Fills the calculated columns of the tables holding rows `change` inserted on sheet `id`, as adopted after the change. */
function fillInsertedRows(state: EditState, id: number, change: SheetAxisChange): void {
  const index = state.sheets.findIndex((each) => each.id === id);
  const current = state.sheets[index];
  if (current !== undefined) applyTableGrowth(state, current, rowInsertGrowth(sheetsOf(state), index, change.at - 1, change.count));
}

/** An insertRows, deleteRows, insertColumns or deleteColumns: every reference follows (axisEdit.ts). */
function applyAxisEdit(state: EditState, op: AxisOp, range: string, edit: number): string[] {
  const read = axisRangeOf(range, AXIS_OPS[op].axis);
  if (typeof read === "string") return [read];
  const tracked = sheetNamed(state, read.sheet);
  if (tracked === null) return [`the workbook has no sheet named "${cutText(read.sheet ?? "")}"`];
  const change: SheetAxisChange = { ...AXIS_OPS[op], sheet: tracked.sheet.name, at: read.at, count: read.count };
  const conflict = axisDeleteConflict(state, tracked.id, change, edit);
  if (conflict !== null) return [conflict];
  const before = sheetsOf(state);
  const after = withAxisChange(before, change);
  if (typeof after === "string") return [after];
  adopt(state, state.sheets, after);
  followAxisChange(state, tracked.id, change);
  state.axisChanges.set(tracked.id, [...(state.axisChanges.get(tracked.id) ?? []), change]);
  state.sheetChanges.set(tracked.id, edit);
  const done = `${change.kind === "insert" ? "inserted" : "deleted"} ${change.count} ${change.axis}(s) at ${axisLabel(change)}`;
  state.changes.push(`${done}, rewriting ${formulasRewritten(before, after, change)} formula(s)`);
  if (change.axis === "row" && change.kind === "insert") fillInsertedRows(state, tracked.id, change);
  return [];
}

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

const isHousekeepingEdit = (edit: WorkbookEdit): edit is HousekeepingEdit => isHousekeepingOp(edit.op);

/** Applies a housekeeping edit (housekeepingRequests.ts); the problems it found. */
function applyHousekeeping(state: EditState, edit: HousekeepingEdit, index: number): string[] {
  if (edit.op === "replace") return applyReplace(state, edit, index);
  if (edit.op === "duplicateSheet") return applyDuplicateSheet(state, edit.sheet, edit.name);
  if (edit.op === "moveSheet") return applyMoveSheet(state, edit.sheet, edit.index, index);
  if (edit.op === "removeDuplicates") return applyRemoveDuplicates(state, edit.range, edit.columns, index);
  if (edit.op === "splitColumn") return applySplit(state, edit.range, edit.delimiter, index);
  return applyTrim(state, edit.range, index);
}

/** Applies one edit to the state; the problems it found, each naming the edit. */
function applyEdit(state: EditState, edit: WorkbookEdit, index: number): string[] {
  const problems = ((): string[] => {
    if (edit.op === "set") return applyWriteAt(state, edit.cell, [[edit.write]], index);
    if (edit.op === "setRows") return applyWriteAt(state, edit.cell, edit.rows, index);
    if (edit.op === "clear") return applyClear(state, edit.range, index);
    if (edit.op === "fill") return applyFill(state, edit.from, edit.range, index);
    if (edit.op === "sort") return applySort(state, edit.range, edit.by, index);
    if (edit.op === "appendRows") return applyAppend(state, edit.sheet, edit.rows, index);
    if (edit.op === "addSheet") return applyAddSheet(state, edit.name, edit.rows, index);
    if (edit.op === "renameSheet") return applyRename(state, edit.sheet, edit.name, index);
    if (edit.op === "deleteSheet") return applyDelete(state, edit.sheet, index);
    if (edit.op === "setSheet") return applySetSheet(state, edit.sheet, edit.change, index);
    if (edit.op === "pasteValues") return applyPasteValues(state, edit.range, index);
    if (edit.op === "move") return applyMove(state, edit.range, edit.to, index);
    if (isHousekeepingEdit(edit)) return applyHousekeeping(state, edit, index);
    if (isGroupEdit(edit)) return applyGroup(state, edit, index);
    return applyAxisEdit(state, edit.op, edit.range, index);
  })();
  return problems.map((problem) => `${editLabel(edit, index)}: ${problem}`);
}

/** Tracked places as cells of the edited workbook, in its reading order. */
function finalCells(state: EditState, places: TrackedPlace[]): EditedCell[] {
  const order = new Map(state.sheets.map((tracked, index) => [tracked.id, index]));
  return places
    .filter((place) => order.has(place.id))
    .toSorted((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0) || a.row - b.row || a.col - b.col)
    .map((place) => ({ sheet: nameOf(state, place.id), row: place.row, col: place.col }));
}

/** Where each tracked sheet came from: a sheet's id is its index before the edits, and an added sheet's is past them. */
const originsOf = (state: EditState, sheetsBefore: number): SheetOrigin[] =>
  state.sheets.map(({ id }) => ({ before: id < sheetsBefore ? id : null, axisChanges: state.axisChanges.get(id) ?? [] }));

/** The state before any edit: each sheet a copy, tracked by its index. */
function startState(sheets: SpreadsheetSheet[], functions: CustomFunctionSet): EditState {
  const tracked = structuredClone(sheets).map((sheet, id) => ({ id, sheet }));
  return {
    sheets: tracked,
    functions,
    nextId: tracked.length,
    writes: new Map(),
    clears: [],
    objectSets: new Map(),
    sheetChanges: new Map(),
    axisChanges: new Map(),
    cleared: [],
    changes: [],
  };
}

/** `sheets` with `edits` applied in order, or every problem found when any edit cannot be applied; `functions` are the
 *  workbook's own, which a sort's keys may call. */
export function applyWorkbookEdits(sheets: SpreadsheetSheet[], edits: WorkbookEdit[], functions: CustomFunctionSet = NO_CUSTOM_FUNCTIONS): WorkbookEditOutcome {
  if (edits.length === 0) return { ok: false, problems: ["there are no edits: nothing would change"] };
  const state = startState(sheets, functions);
  const problems = edits.flatMap((edit, index) => applyEdit(state, edit, index));
  if (problems.length > 0) return { ok: false, problems };
  const written = finalCells(
    state,
    [...state.writes.values()].map(({ place }) => place),
  );
  const cleared = finalCells(state, state.cleared);
  return {
    ok: true,
    sheets: state.sheets.map(({ sheet }) => sheet),
    written,
    cleared,
    changes: state.changes,
    before: sheets,
    origins: originsOf(state, sheets.length),
  };
}
