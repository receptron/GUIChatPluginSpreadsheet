// Cells written into a sheet's data as a block (a paste, a fill), refused where a protected sheet locks a cell,
// and a cell copied to another place with its formula's references moved, as Excel copies one. Pure.

import { mayEditCell } from "../core/editableCell";
import type { SheetProtection } from "../core/sheetProtection";
import type { StorableCell } from "../core/types";
import { writtenCell } from "../core/workbookEditState";
import { withReferencesOffset, type CellOffset } from "agentcalc/internal/referenceShift";
import type { CellCoord } from "./sheetHeadings";

/** One cell to write: where, and the stored cell it becomes. */
export interface CellWrite extends CellCoord {
  cell: StorableCell;
}

/** The value a stored cell holds, whether written bare (`5`, `"=A1"`) or as `{ v }`; undefined for none. */
export const storedValue = (cell: StorableCell | undefined): unknown => (typeof cell === "object" && cell !== null ? cell.v : cell);

/** `value` in the place of `template`'s, its format and style kept and its rich text left with the old text (writtenCell). */
export const withValue = (template: StorableCell | undefined, value: number | string): StorableCell =>
  typeof template === "object" && template !== null ? writtenCell(template, { v: value }) : value;

/** Whether the cell holds nothing a person would see: no cell, null, or an empty text. */
export const isEmptyCell = (cell: StorableCell | undefined): boolean => {
  const value = storedValue(cell);
  return value === undefined || value === null || value === "";
};

const isFormulaText = (value: unknown): value is string => typeof value === "string" && value.startsWith("=");

/** `cell` copied `offset` away: its value, format and style, with a formula's relative references moved. */
export function copiedCell(cell: StorableCell | undefined, offset: CellOffset): StorableCell {
  if (cell === undefined || cell === null) return null;
  if (typeof cell !== "object") return isFormulaText(cell) ? withReferencesOffset(cell, offset) : cell;
  return isFormulaText(cell.v) ? { ...cell, v: withReferencesOffset(cell.v, offset) } : { ...cell };
}

/** Whether any write lands on a cell `protection` locks; Excel then refuses the whole paste or fill. */
export const writesLockedCell = (protection: SheetProtection | null, writes: readonly CellCoord[]): boolean =>
  writes.some(({ row, col }) => !mayEditCell(protection, row, col));

/** `data` with each write made, the rows and rows' cells it needs added as empty; `data` itself is left as it was. */
export function withCellsWritten(data: readonly (readonly StorableCell[])[], writes: readonly CellWrite[]): StorableCell[][] {
  const height = writes.reduce((rows, write) => Math.max(rows, write.row + 1), data.length);
  // Holes become the null they are saved as, and every row is a copy the writes can fill in.
  const rows = Array.from({ length: height }, (_, row) => Array.from(data[row] ?? [], (cell): StorableCell => cell ?? null));
  writes.forEach(({ row, col, cell }) => {
    const cells = rows[row] ?? [];
    const padFrom = cells.length;
    cells[col] = cell;
    cells.fill(null, padFrom, col);
  });
  return rows;
}

/** The writes that change something: an empty cell written where nothing is stored is left out, so a fill past the data does not grow it. */
export const effectiveWrites = (data: readonly (readonly StorableCell[])[], writes: readonly CellWrite[]): CellWrite[] =>
  writes.filter(({ row, col, cell }) => cell !== null || (data[row]?.[col] ?? null) !== null);
