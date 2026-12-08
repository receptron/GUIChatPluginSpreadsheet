// The cells an edit changed, and writing them back one way or the other, for undo and redo.

import type { SpreadsheetSheet, StorableCell } from "../core/types";

/** One cell an edit changed: where it is, and its stored cell before and after. */
export interface CellChange {
  sheet: number;
  row: number;
  col: number;
  before: StorableCell;
  after: StorableCell;
}

/** Which side of a change to write: `before` takes the edit back, `after` makes it again. */
export type ChangeSide = "before" | "after";

// A hole in a row is saved as null, so it compares as one.
const cellText = (cell: StorableCell | undefined): string => JSON.stringify(cell ?? null);

// JSON leaves out an undefined property, so this is the sheet's name, functions and anything else, without its cells.
const sheetWithoutData = (sheet: SpreadsheetSheet): string => JSON.stringify({ ...sheet, data: undefined });

const sameShape = (before: SpreadsheetSheet, after: SpreadsheetSheet): boolean =>
  sheetWithoutData(before) === sheetWithoutData(after) &&
  before.data.length === after.data.length &&
  before.data.every((cells, row) => cells.length === after.data[row]?.length);

function sheetChanges(before: SpreadsheetSheet, after: SpreadsheetSheet, sheet: number): CellChange[] {
  return before.data.flatMap((cells, row) =>
    Array.from({ length: cells.length }, (_, col) => ({ sheet, row, col, before: cells[col] ?? null, after: after.data[row]?.[col] ?? null })).filter(
      (change) => cellText(change.before) !== cellText(change.after),
    ),
  );
}

/** The cells `after` changed from `before`, in sheet and reading order; null when the workbook's
 *  shape changed (sheets, a sheet's name or functions, a row count or row length), which cells cannot undo. */
export function cellChanges(before: readonly SpreadsheetSheet[], after: readonly SpreadsheetSheet[]): CellChange[] | null {
  if (before.length !== after.length) return null;
  if (!before.every((sheet, index) => after[index] !== undefined && sameShape(sheet, after[index]))) return null;
  return before.flatMap((sheet, index) => (after[index] ? sheetChanges(sheet, after[index], index) : []));
}

const otherSide = (side: ChangeSide): ChangeSide => (side === "before" ? "after" : "before");

const holds = (sheets: readonly SpreadsheetSheet[], change: CellChange, side: ChangeSide): boolean => {
  const row = sheets[change.sheet]?.data[change.row];
  return row !== undefined && change.col < row.length && cellText(row[change.col]) === cellText(change[side]);
};

const withCell = (sheet: SpreadsheetSheet, change: CellChange, side: ChangeSide): SpreadsheetSheet => ({
  ...sheet,
  // Built by index, as `map` would skip a hole in the row and leave the cell unwritten.
  data: sheet.data.map((cells, row) =>
    row === change.row ? Array.from({ length: cells.length }, (_, col) => (col === change.col ? change[side] : (cells[col] ?? null))) : cells,
  ),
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
