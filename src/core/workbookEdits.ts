// A saved workbook with an agent's edits applied, in order: cells written or cleared, rows appended,
// sheets added, renamed or deleted. All or nothing: when any edit cannot be applied, the problems are
// returned and no workbook, so a half-applied call never reaches the file. Pure.

import { isAreaOnExcelGrid } from "../engine/excelGrid";
import { sameSheetName, sheetIndexMatching } from "../engine/sheetNames";
import { cellName, areaName } from "./explainText";
import { formulaIn, isBlankStored } from "./workbookCells";
import { parseRange } from "./rangeValues";
import { withSheetRenamed } from "./sheetRename";
import { AXIS_OPS, isAxisEdit, type AxisEdit, type CellWrite, type RowsWrite, type WorkbookEdit } from "./editRequests";
import { withAxisChange } from "./axisEdit";
import { movedAreas, movedPlace } from "./axisEditPlaces";
import { axisRangeOf } from "./axisRange";
import { indexToColumn } from "../engine/parser";
import type { SheetAxisChange } from "../engine/referenceShift";
import type { CellArea } from "./errorOrigins";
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
  nextId: number;
  /** Which edit wrote each cell, by `id:row:col`. */
  writes: Map<string, { place: TrackedPlace; edit: number }>;
  clears: { id: number; area: CellArea; edit: number }[];
  /** Which edit last renamed each sheet, by id. */
  renames: Map<number, number>;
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
  if (place === null) return `"${written}" is not a cell or range such as Data!B2 or Data!B2:D9`;
  const corners = { startRow: place.startRow + 1, endRow: place.endRow + 1, startCol: place.startCol, endCol: place.endCol };
  if (!isAreaOnExcelGrid(corners)) return `"${written}" lies past Excel's grid (rows 1 to 1048576, columns A to XFD)`;
  const tracked = sheetNamed(state, place.sheetName);
  if (tracked === null) return `the workbook has no sheet named "${place.sheetName ?? ""}"`;
  return { tracked, area: { sheet: tracked.sheet.name, top: place.startRow, bottom: place.endRow, left: place.startCol, right: place.endCol } };
}

const cellValueOf = (cell: StorableCell | undefined): SpreadsheetCellValue | undefined => {
  if (cell === null || cell === undefined) return undefined;
  if (typeof cell !== "object") return cell;
  return cell.v ?? undefined;
};

const formatOf = (cell: StorableCell | undefined): string | undefined => (cell !== null && typeof cell === "object" ? cell.f : undefined);

const styleOf = (cell: StorableCell | undefined): unknown => (cell !== null && typeof cell === "object" ? cell.s : undefined);

/** The cell after a write: what the write gives, and the cell's own value, format or style where it gives none. */
export function writtenCell(existing: StorableCell | undefined, write: CellWrite): StorableCell {
  const v = write.v ?? cellValueOf(existing);
  const f = write.f ?? formatOf(existing);
  const s = write.s ?? styleOf(existing);
  return { ...(v === undefined ? {} : { v }), ...(f === undefined ? {} : { f }), ...(s === undefined ? {} : { s }) };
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

const insideArea = (area: CellArea, { row, col }: { row: number; col: number }): boolean =>
  area.top <= row && row <= area.bottom && area.left <= col && col <= area.right;

/** Writes `rows` with its top-left at `row`, `col` of the tracked sheet; the problems it found instead. */
function writeRows(state: EditState, tracked: TrackedSheet, at: { row: number; col: number }, rows: RowsWrite, edit: number): string[] {
  const writes = rows.flatMap((cells, rowOffset) =>
    cells.flatMap((write, colOffset) => (write === null ? [] : [{ place: { id: tracked.id, row: at.row + rowOffset, col: at.col + colOffset }, write }])),
  );
  const problems = writes.flatMap(({ place }) => writeConflict(state, place, edit) ?? []);
  if (problems.length > 0) return problems;
  writes.forEach(({ place, write }) => {
    const cells = rowReaching(tracked.sheet, place.row, place.col);
    cells[place.col] = writtenCell(cells[place.col], write);
    state.writes.set(placeKey(place), { place, edit });
  });
  return [];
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
  if (area.top !== area.bottom || area.left !== area.right) return [`"${cell}" is a range; name the one cell the rows start at`];
  if (!blockOnGrid(area.top, area.left, rows)) return [`the rows written from "${cell}" run past Excel's grid`];
  return writeRows(state, tracked, { row: area.top, col: area.left }, rows, edit);
}

/** The row below the last one holding a value, where appended rows start. */
const rowAfterValues = (sheet: SpreadsheetSheet): number =>
  sheet.data.reduce((after, row, index) => (row.some((cell) => !isBlankStored(cell)) ? index + 1 : after), 0);

function applyAppend(state: EditState, sheetName: string, rows: RowsWrite, edit: number): string[] {
  const tracked = sheetNamed(state, sheetName);
  if (tracked === null) return [`the workbook has no sheet named "${sheetName}"`];
  const row = rowAfterValues(tracked.sheet);
  if (!blockOnGrid(row, 0, rows)) return [`the rows appended to "${sheetName}" run past Excel's grid`];
  return writeRows(state, tracked, { row, col: 0 }, rows, edit);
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

function applyClear(state: EditState, range: string, edit: number): string[] {
  const named = areaNamed(state, range);
  if (typeof named === "string") return [named];
  const conflict = clearConflict(state, named.tracked.id, named.area, edit);
  if (conflict !== null) return [conflict];
  blankArea(state, named.tracked, named.area);
  state.clears.push({ id: named.tracked.id, area: named.area, edit });
  state.changes.push(`cleared ${areaName(named.area, "")}`);
  return [];
}

/** Why `name` cannot name a sheet beside the others (all but `self`), or null. */
function nameProblem(state: EditState, name: string, self: number | null): string | null {
  if (name.trim() === "") return "a sheet name cannot be blank";
  const taken = state.sheets.find((tracked) => tracked.id !== self && sameSheetName(tracked.sheet.name, name));
  return taken === undefined ? null : `the workbook already has a sheet named "${taken.sheet.name}"`;
}

function applyAddSheet(state: EditState, name: string, rows: RowsWrite, edit: number): string[] {
  const problem = nameProblem(state, name, null);
  if (problem !== null) return [problem];
  if (!blockOnGrid(0, 0, rows)) return [`the rows of sheet "${name}" run past Excel's grid`];
  const tracked: TrackedSheet = { id: state.nextId, sheet: { name, data: [[]] } };
  state.nextId += 1;
  state.sheets.push(tracked);
  state.changes.push(`added sheet "${name}"`);
  return writeRows(state, tracked, { row: 0, col: 0 }, rows, edit);
}

/** Rewrites every formula of the workbook naming `oldName` to name `newName`; how many it rewrote. */
function renameInFormulas(state: EditState, oldName: string, newName: string): number {
  const names = state.sheets.map((tracked) => tracked.sheet.name);
  const rewrites = state.sheets.flatMap(({ sheet }) =>
    sheet.data.flatMap((cells) =>
      cells.flatMap((cell, col) => {
        const formula = formulaIn(cell);
        const rewritten = formula === null ? formula : withSheetRenamed(formula, names, oldName, newName);
        return rewritten === null || rewritten === formula ? [] : [{ cells, col, rewritten }];
      }),
    ),
  );
  rewrites.forEach(({ cells, col, rewritten }) => {
    cells[col] = writtenCell(cells[col], { v: rewritten });
  });
  return rewrites.length;
}

function applyRename(state: EditState, sheetName: string, name: string, edit: number): string[] {
  const tracked = sheetNamed(state, sheetName);
  if (tracked === null) return [`the workbook has no sheet named "${sheetName}"`];
  const problem = nameProblem(state, name, tracked.id);
  if (problem !== null) return [problem];
  const oldName = tracked.sheet.name;
  const rewritten = renameInFormulas(state, oldName, name);
  tracked.sheet.name = name;
  state.renames.set(tracked.id, edit);
  state.changes.push(`renamed sheet "${oldName}" to "${name}", rewriting ${rewritten} formula(s) that named it`);
  return [];
}

/** The earlier write, clear or rename of sheet `id`, as a sentence, when edit `edit` deletes it; or null. */
function deleteConflict(state: EditState, id: number, edit: number): string | null {
  const written = [...state.writes.values()].find(({ place }) => place.id === id)?.edit;
  const other = written ?? state.clears.find((clear) => clear.id === id)?.edit ?? state.renames.get(id);
  return other === undefined
    ? null
    : `edits ${other + 1} and ${edit + 1} conflict: edit ${other + 1} changes sheet "${nameOf(state, id)}" and edit ${edit + 1} deletes it`;
}

function applyDelete(state: EditState, sheetName: string, edit: number): string[] {
  const tracked = sheetNamed(state, sheetName);
  if (tracked === null) return [`the workbook has no sheet named "${sheetName}"`];
  if (state.sheets.length === 1) return [`"${tracked.sheet.name}" is the workbook's only sheet, and a workbook needs one`];
  const conflict = deleteConflict(state, tracked.id, edit);
  if (conflict !== null) return [conflict];
  state.sheets = state.sheets.filter((each) => each.id !== tracked.id);
  state.changes.push(`deleted sheet "${tracked.sheet.name}"`);
  return [];
}

/** A write that the change would delete (or push off the grid), as the sentence refusing it; or null. */
function axisConflict(state: EditState, id: number, change: SheetAxisChange, edit: number): string | null {
  const hit = [...state.writes.values()].find(({ place }) => place.id === id && movedPlace(place, change) === null);
  if (hit === undefined) return null;
  const cell = cellName(nameOf(state, id), hit.place.row, hit.place.col, "");
  const how = change.kind === "delete" ? `deletes its ${change.axis}` : "pushes it past the grid";
  return `edits ${hit.edit + 1} and ${edit + 1} conflict: edit ${hit.edit + 1} writes ${cell} and edit ${edit + 1} ${how}`;
}

/** Moves the cells and areas earlier edits wrote and cleared on sheet `id` with the change. */
function moveTracked(state: EditState, id: number, change: SheetAxisChange): void {
  const onSheet = <T extends { id: number; row: number; col: number }>(place: T): T | null => (place.id === id ? movedPlace(place, change) : place);
  state.writes = new Map(
    [...state.writes.values()].flatMap((entry) => {
      const place = onSheet(entry.place);
      return place === null ? [] : [[placeKey(place), { ...entry, place }] as const];
    }),
  );
  state.cleared = state.cleared.flatMap((place) => onSheet(place) ?? []);
  state.clears = state.clears.flatMap((clear) => (clear.id === id ? movedAreas(clear.area, change).map((area) => ({ ...clear, area })) : [clear]));
}

/** `5:7` or `B:C`, as the change names its rows or columns. */
function spanText(change: SheetAxisChange): string {
  const last = change.at + change.count - 1;
  return change.axis === "row" ? `${change.at}:${last}` : `${indexToColumn(change.at - 1)}:${indexToColumn(last - 1)}`;
}

/** An insert or delete of rows or columns: the sheet's cells move and every formula's references with them. */
function applyAxisEdit(state: EditState, edit: AxisEdit, index: number): string[] {
  const range = axisRangeOf(edit.range, AXIS_OPS[edit.op].axis);
  if (typeof range === "string") return [range];
  const tracked = sheetNamed(state, range.sheet);
  if (tracked === null) return [`the workbook has no sheet named "${range.sheet ?? ""}"`];
  const change: SheetAxisChange = { ...AXIS_OPS[edit.op], sheet: tracked.sheet.name, at: range.at, count: range.count };
  const conflict = axisConflict(state, tracked.id, change, index);
  if (conflict !== null) return [conflict];
  const moved = withAxisChange(
    state.sheets.map((each) => each.sheet),
    change,
  );
  if (typeof moved === "string") return [moved];
  state.sheets.forEach((each, position) => {
    each.sheet = moved[position] ?? each.sheet;
  });
  moveTracked(state, tracked.id, change);
  state.changes.push(`${change.kind === "insert" ? "inserted" : "deleted"} ${change.axis}s ${spanText(change)} of "${change.sheet}", moving every reference to the cells after them`);
  return [];
}

/** Applies one edit to the state; the problems it found, each naming the edit. */
function applyEdit(state: EditState, edit: WorkbookEdit, index: number): string[] {
  const problems = ((): string[] => {
    if (edit.op === "set") return applyWriteAt(state, edit.cell, [[edit.write]], index);
    if (edit.op === "setRows") return applyWriteAt(state, edit.cell, edit.rows, index);
    if (edit.op === "clear") return applyClear(state, edit.range, index);
    if (edit.op === "appendRows") return applyAppend(state, edit.sheet, edit.rows, index);
    if (edit.op === "addSheet") return applyAddSheet(state, edit.name, edit.rows, index);
    if (edit.op === "renameSheet") return applyRename(state, edit.sheet, edit.name, index);
    if (isAxisEdit(edit)) return applyAxisEdit(state, edit, index);
    return applyDelete(state, edit.sheet, index);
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

/** `sheets` with `edits` applied in order, or every problem found when any edit cannot be applied. */
export function applyWorkbookEdits(sheets: SpreadsheetSheet[], edits: WorkbookEdit[]): WorkbookEditOutcome {
  if (edits.length === 0) return { ok: false, problems: ["there are no edits: nothing would change"] };
  const tracked = structuredClone(sheets).map((sheet, id) => ({ id, sheet }));
  const state: EditState = { sheets: tracked, nextId: tracked.length, writes: new Map(), clears: [], renames: new Map(), cleared: [], changes: [] };
  const problems = edits.flatMap((edit, index) => applyEdit(state, edit, index));
  if (problems.length > 0) return { ok: false, problems };
  const written = finalCells(
    state,
    [...state.writes.values()].map(({ place }) => place),
  );
  return { ok: true, sheets: state.sheets.map(({ sheet }) => sheet), written, cleared: finalCells(state, state.cleared), changes: state.changes };
}
