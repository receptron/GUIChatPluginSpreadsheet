// The cells the cell editor reaches, what it shows for one, and writing an edited cell back. The table is
// drawn as wide as its widest row, so a cell past the end of a short row is drawn, and edits as an empty one.

import type { StorableCell } from "../core/types";
import type { CellPosition } from "./keyboardNav";

/** A sheet's stored rows as JSON may hold them: a row can be missing, or null. */
export type StoredRows = readonly (readonly StorableCell[] | null | undefined)[];

/** How many rows the table draws, and how many columns: its widest row's. */
export interface GridSize {
  rows: number;
  cols: number;
}

const lengthOf = (row: unknown): number => (Array.isArray(row) ? row.length : 0);

/** The grid drawn for `rows`: one row each, as wide as the widest. */
export const gridSizeOf = (rows: readonly unknown[]): GridSize => ({
  rows: rows.length,
  cols: rows.reduce<number>((widest, row) => Math.max(widest, lengthOf(row)), 0),
});

const isIndexBelow = (index: number, count: number): boolean => Number.isInteger(index) && index >= 0 && index < count;

/** Whether `row`, `col` is a cell of the grid `size`. */
export const isInGrid = (size: GridSize, row: number, col: number): boolean => isIndexBelow(row, size.rows) && isIndexBelow(col, size.cols);

/** The cell stored at `row`, `col`; null, an empty cell, where its row stores none. */
export function storedCellAt(rows: StoredRows, row: number, col: number): StorableCell {
  const cells: unknown = rows[row];
  if (!Array.isArray(cells) || !isIndexBelow(col, cells.length)) return null;
  const cell: StorableCell | undefined = rows[row]?.[col];
  return cell ?? null;
}

// A hole, or a cell past the row's end, is written as the null JSON saves it as.
const rowWith = (rows: StoredRows, at: CellPosition, cell: StorableCell): StorableCell[] =>
  Array.from({ length: Math.max(lengthOf(rows[at.row]), at.col + 1) }, (_, col) => (col === at.col ? cell : storedCellAt(rows, at.row, col)));

/** `rows` with `cell` written at `at`: rows are added and the row padded with empty cells up to it,
 *  and every other cell and row is kept as it was. `rows` itself is left as it was. */
export function withCellWritten(rows: StoredRows, at: CellPosition, cell: StorableCell): StoredRows {
  const added = Array.from({ length: Math.max(0, at.row + 1 - rows.length) }, (): StorableCell[] => []);
  return [...rows, ...added].map((cells, row) => (row === at.row ? rowWith(rows, at, cell) : cells));
}
