// Excel's "inconsistent calculated column formula in tables": a table column whose formulas mostly
// share one formula (in R1C1 form, so `=[@Qty]*[@Price]` in every row is one) is a calculated column,
// and any other cell in it is an exception: a formula of another form, or a value typed over the
// formula. A column is calculated when one form fills more than half its data rows. Pure.

import type { AuditCells } from "./auditCells";
import { copiedFormula, patternKey, type GridCell } from "./formulaPattern";

/** Where a table's data rows and columns are on its sheet (0-based). */
export interface TableBody {
  name: string;
  columns: readonly string[];
  firstCol: number;
  firstDataRow: number;
  lastDataRow: number;
}

export interface ColumnException {
  cell: GridCell;
  table: string;
  column: string;
  /** The column's formula copied into the cell. */
  expected: string;
  /** The cell's own formula, or null when a value is typed there. */
  written: string | null;
}

/** The index of the first key that fills more than half of `keys`, or null when none does: the row holding a
 *  calculated column's formula. A null key is a row without a formula. */
export function majorityKeyIndex(keys: readonly (string | null)[]): number | null {
  const counts = new Map<string, number>();
  keys.forEach((key) => key !== null && counts.set(key, (counts.get(key) ?? 0) + 1));
  const master = [...counts].find(([, count]) => count * 2 > keys.length);
  return master === undefined ? null : keys.indexOf(master[0]);
}

/** The column's formula and the first cell holding it, or null when no form fills more than half its rows. */
function columnFormula(cells: AuditCells, rows: readonly GridCell[]): GridCell | null {
  const keys = rows.map((cell) => {
    const formula = cells.formulaAt(cell);
    return formula === null ? null : patternKey(formula, cell);
  });
  const index = majorityKeyIndex(keys);
  return index === null ? null : (rows[index] ?? null);
}

/** The exceptions in one column: every non-blank cell whose formula is not the column's. */
function columnExceptions(cells: AuditCells, table: TableBody, column: number): ColumnException[] {
  const col = table.firstCol + column;
  const rows = Array.from({ length: table.lastDataRow - table.firstDataRow + 1 }, (_, index) => ({ row: table.firstDataRow + index, col }));
  const master = columnFormula(cells, rows);
  const formula = master === null ? null : cells.formulaAt(master);
  if (master === null || formula === null) return [];
  const key = patternKey(formula, master);
  return rows.flatMap((cell) => {
    const written = cells.formulaAt(cell);
    if (written === null ? cells.isBlankAt(cell) : patternKey(written, cell) === key) return [];
    return [{ cell, table: table.name, column: table.columns[column] ?? "", expected: copiedFormula(formula, master, cell), written }];
  });
}

/** Every exception in the table's calculated columns, column by column. */
export const calculatedColumnExceptions = (cells: AuditCells, table: TableBody): ColumnException[] =>
  table.columns.flatMap((_, column) => columnExceptions(cells, table, column));
