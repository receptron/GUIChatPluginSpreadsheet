// The state applyWorkbookEdits threads through the edits, and the cell writes every kind of edit shares:
// sheets tracked across renames, which edit wrote or cleared each cell, and the all-or-nothing write.

import { isAreaOnExcelGrid } from "agentcalc/internal/excelGrid";
import { sheetIndexMatching } from "agentcalc/internal/sheetNames";
import { cellName } from "./explainText";
import { formulaIn } from "./workbookCells";
import { isBlankStored } from "./blankStored";
import { parseRange } from "./rangeValues";
import { arrayWriteProblem, withArrayFormulasCleared } from "./arrayFormulaEdit";
import { cutText } from "./cutText";
import type { CustomFunctionSet } from "agentcalc/internal/customFunctions";
import type { SheetAxisChange } from "agentcalc/internal/referenceShift";
import type { CellWrite, RowsWrite } from "./editRequests";
import type { CellArea } from "./errorOrigins";
import type { CellBlock } from "./cellBlocks";
import type { SpreadsheetCellValue, SpreadsheetSheet, StorableCell } from "./types";

/** A sheet while the edits run, known by an id that survives a rename. */
export interface TrackedSheet {
  id: number;
  sheet: SpreadsheetSheet;
}

/** A place on a tracked sheet. */
export interface TrackedPlace {
  id: number;
  row: number;
  col: number;
}

export interface EditState {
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

export const placeKey = ({ id, row, col }: TrackedPlace): string => `${id}:${row}:${col}`;

export const nameOf = (state: EditState, id: number): string => state.sheets.find((tracked) => tracked.id === id)?.sheet.name ?? "";

/** The tracked sheet a written name names; no name is the first sheet. */
export function sheetNamed(state: EditState, written: string | null): TrackedSheet | null {
  if (written === null) return state.sheets[0] ?? null;
  const index = sheetIndexMatching(
    state.sheets.map((tracked) => tracked.sheet.name),
    written,
  );
  return state.sheets[index] ?? null;
}

/** The sheet and area a written range names, or the reason it names none. */
export function areaNamed(state: EditState, written: string): { tracked: TrackedSheet; area: CellArea } | string {
  const place = parseRange(written.trim());
  if (place === null) return `"${cutText(written)}" is not a cell or range such as Data!B2 or Data!B2:D9`;
  const corners = { startRow: place.startRow + 1, endRow: place.endRow + 1, startCol: place.startCol, endCol: place.endCol };
  if (!isAreaOnExcelGrid(corners)) return `"${cutText(written)}" lies past Excel's grid (rows 1 to 1048576, columns A to XFD)`;
  const tracked = sheetNamed(state, place.sheetName);
  if (tracked === null) return `the workbook has no sheet named "${cutText(place.sheetName ?? "")}"`;
  return { tracked, area: { sheet: tracked.sheet.name, top: place.startRow, bottom: place.endRow, left: place.startCol, right: place.endCol } };
}

export const cellValueOf = (cell: StorableCell | undefined): SpreadsheetCellValue | undefined => {
  if (cell === null || cell === undefined) return undefined;
  if (typeof cell !== "object") return cell;
  return cell.v ?? undefined;
};

export const formatOf = (cell: StorableCell | undefined): string | undefined => (cell !== null && typeof cell === "object" ? cell.f : undefined);

export const styleOf = (cell: StorableCell | undefined): unknown => (cell !== null && typeof cell === "object" ? cell.s : undefined);

/** A cell's rich text runs, kept by a write that leaves its value as it is. */
const runsOf = (cell: StorableCell | undefined): unknown => (cell !== null && typeof cell === "object" ? cell.runs : undefined);

/** The cell after a write: what the write gives, and the cell's own value, format or style where it gives none; `"s": null` removes the style.
 *  A write that leaves the value keeps the cell's rich text. */
export function writtenCell(existing: StorableCell | undefined, write: CellWrite): StorableCell {
  const v = write.v ?? cellValueOf(existing);
  const f = write.f ?? formatOf(existing);
  const s = Object.hasOwn(write, "s") ? write.s : styleOf(existing);
  const runs = write.v === undefined ? runsOf(existing) : undefined;
  const cell = {
    ...(v === undefined ? {} : { v }),
    ...(f === undefined ? {} : { f }),
    ...(s === undefined || s === null ? {} : { s }),
    ...(runs === undefined ? {} : { runs }),
  };
  return Object.keys(cell).length === 0 ? null : cell;
}

/** The sheet's row `row`, grown with empty rows and blank cells so that `col` is on it. */
export function rowReaching(sheet: SpreadsheetSheet, row: number, col: number): StorableCell[] {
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

export const insideArea = (area: CellBlock, { row, col }: { row: number; col: number }): boolean =>
  area.top <= row && row <= area.bottom && area.left <= col && col <= area.right;

/** One cell a write edit puts on a tracked sheet: what was asked of it, and the cell it becomes from the one there. */
export interface PlannedWrite {
  place: TrackedPlace;
  asked: CellWrite;
  cellAfter: (existing: StorableCell | undefined) => StorableCell;
}

/** Makes the writes, all or none: the problems they would cause instead, each a part of an array formula or a conflict. */
export function writePlanned(state: EditState, tracked: TrackedSheet, writes: readonly PlannedWrite[], edit: number): string[] {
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
export function writeRows(state: EditState, tracked: TrackedSheet, at: { row: number; col: number }, rows: RowsWrite, edit: number): string[] {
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
export function blockOnGrid(row: number, col: number, rows: RowsWrite): boolean {
  const { height, width } = blockSize(rows);
  return isAreaOnExcelGrid({ startRow: row + 1, endRow: row + Math.max(height, 1), startCol: col, endCol: col + Math.max(width, 1) - 1 });
}

/** Blanks the cells of the area that are on the sheet's data, noting those that held something. */
export function blankArea(state: EditState, tracked: TrackedSheet, area: CellArea): void {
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
export function keepArrayFormulasOutside(sheet: SpreadsheetSheet, area: CellArea): void {
  if (sheet.arrayFormulas === undefined) return;
  const kept = withArrayFormulasCleared(sheet.arrayFormulas, area);
  if (kept.length > 0) sheet.arrayFormulas = kept;
  else delete sheet.arrayFormulas;
}

export const sheetsOf = (state: EditState): SpreadsheetSheet[] => state.sheets.map((tracked) => tracked.sheet);

/** How many cells hold a formula in `before` that is written differently in `after`, sheet for sheet. */
export const formulasChanged = (before: SpreadsheetSheet[], after: SpreadsheetSheet[]): number =>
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
export function adopt(state: EditState, kept: TrackedSheet[], next: SpreadsheetSheet[]): void {
  state.sheets = kept.map((tracked, index) => ({ id: tracked.id, sheet: next[index] ?? tracked.sheet }));
}
