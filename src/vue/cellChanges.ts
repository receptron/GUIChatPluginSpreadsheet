// The cells an edit changed, and writing them back one way or the other, for undo and redo.

import type { SpreadsheetSheet, StorableCell } from "../core/types";

/** A count before an edit and after it. */
export interface LengthChange {
  before: number;
  after: number;
}

/** One cell an edit changed: where it is, and its stored cell before and after. */
export interface CellChange {
  sheet: number;
  row: number;
  col: number;
  before: StorableCell;
  after: StorableCell;
  /** Set when the edit lengthened the sheet: its row count, and the length of this cell's row. */
  grown?: { rows: LengthChange; rowLength: LengthChange };
}

/** Which side of a change to write: `before` takes the edit back, `after` makes it again. */
export type ChangeSide = "before" | "after";

// A hole in a row is saved as null, so it compares as one.
const cellText = (cell: StorableCell | undefined): string => JSON.stringify(cell ?? null);

// JSON leaves out an undefined property, so this is the sheet's name, functions and anything else, without its cells.
const sheetWithoutData = (sheet: SpreadsheetSheet): string => JSON.stringify({ ...sheet, data: undefined });

const rowLength = (sheet: SpreadsheetSheet, row: number): number => sheet.data[row]?.length ?? 0;

const sameShape = (before: SpreadsheetSheet, after: SpreadsheetSheet): boolean =>
  before.data.length === after.data.length && before.data.every((cells, row) => cells.length === rowLength(after, row));

// Rows only added at the end, and cells only added past a row's end.
const onlyGrew = (before: SpreadsheetSheet, after: SpreadsheetSheet): boolean =>
  after.data.length >= before.data.length && before.data.every((cells, row) => cells.length <= rowLength(after, row));

function sheetChanges(before: SpreadsheetSheet, after: SpreadsheetSheet, sheet: number): CellChange[] {
  return after.data.flatMap((cells, row) =>
    Array.from({ length: cells.length }, (_, col) => ({ sheet, row, col, before: before.data[row]?.[col] ?? null, after: cells[col] ?? null })).filter(
      (change) => cellText(change.before) !== cellText(change.after),
    ),
  );
}

// Each row that changed length holds a changed cell, so its step writes the length back.
const growthIsRecorded = (before: SpreadsheetSheet, after: SpreadsheetSheet, changes: readonly CellChange[]): boolean =>
  changes.length > 0 && after.data.every((cells, row) => cells.length === rowLength(before, row) || changes.some((change) => change.row === row));

const withGrowth = (before: SpreadsheetSheet, after: SpreadsheetSheet, change: CellChange): CellChange => ({
  ...change,
  grown: {
    rows: { before: before.data.length, after: after.data.length },
    rowLength: { before: rowLength(before, change.row), after: rowLength(after, change.row) },
  },
});

/** The cells of one sheet `after` changed from `before`; null when its shape changed other than by growing. */
function sheetEdit(before: SpreadsheetSheet, after: SpreadsheetSheet, sheet: number): CellChange[] | null {
  if (sheetWithoutData(before) !== sheetWithoutData(after)) return null;
  const changes = sheetChanges(before, after, sheet);
  if (sameShape(before, after)) return changes;
  if (!onlyGrew(before, after) || !growthIsRecorded(before, after, changes)) return null;
  return changes.map((change) => withGrowth(before, after, change));
}

/** The cells `after` changed from `before`, in sheet and reading order; null when the workbook's shape
 *  changed other than by rows and cells added past the end (sheets, a sheet's name or functions, a row
 *  removed or shortened, or a row lengthened with no changed cell), which cells cannot undo. */
export function cellChanges(before: readonly SpreadsheetSheet[], after: readonly SpreadsheetSheet[]): CellChange[] | null {
  if (before.length !== after.length) return null;
  const edits = before.map((sheet, index) => {
    const edited = after[index];
    return edited ? sheetEdit(sheet, edited, index) : null;
  });
  return edits.every((edit) => edit !== null) ? edits.flat() : null;
}

const otherSide = (side: ChangeSide): ChangeSide => (side === "before" ? "after" : "before");

const holdsLengths = (sheet: SpreadsheetSheet, change: CellChange, side: ChangeSide): boolean =>
  !change.grown || (sheet.data.length === change.grown.rows[side] && rowLength(sheet, change.row) === change.grown.rowLength[side]);

// A grown change's lengths were checked, and a cell past its row's end reads as the null it was.
const holds = (sheets: readonly SpreadsheetSheet[], change: CellChange, side: ChangeSide): boolean => {
  const sheet = sheets[change.sheet];
  if (!sheet || !holdsLengths(sheet, change, side)) return false;
  return (change.grown !== undefined || change.col < rowLength(sheet, change.row)) && cellText(sheet.data[change.row]?.[change.col]) === cellText(change[side]);
};

// Built by index, as `map` would skip a hole in the row and leave the cell unwritten; a grown change
// also cuts or pads the row to its length on `side`.
const rowWith = (cells: readonly StorableCell[], change: CellChange, side: ChangeSide): StorableCell[] =>
  Array.from({ length: change.grown?.rowLength[side] ?? cells.length }, (_, col) => (col === change.col ? change[side] : (cells[col] ?? null)));

const withCell = (sheet: SpreadsheetSheet, change: CellChange, side: ChangeSide): SpreadsheetSheet => ({
  ...sheet,
  data: Array.from({ length: change.grown?.rows[side] ?? sheet.data.length }, (_, row) => {
    const cells = sheet.data[row] ?? [];
    return row === change.row ? rowWith(cells, change, side) : cells;
  }),
});

/** `sheets` with each changed cell set to its `side`; null when a cell no longer holds the other side,
 *  so a step never writes over a change it did not make. `sheets` itself is left as it was. */
export function withCellChanges(sheets: readonly SpreadsheetSheet[], changes: readonly CellChange[], side: ChangeSide): SpreadsheetSheet[] | null {
  if (!changes.every((change) => holds(sheets, change, otherSide(side)))) return null;
  return changes.reduce<SpreadsheetSheet[]>(
    (written, change) => written.map((sheet, index) => (index === change.sheet ? withCell(sheet, change, side) : sheet)),
    [...sheets],
  );
}
