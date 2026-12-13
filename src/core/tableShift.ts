// A sheet's Excel tables after rows or columns are inserted or deleted, moved as the cells they cover move: the
// range grows, shrinks or moves as a range in a formula does, and the table is removed once its cells or its
// header row are gone, since its column names are that row. A deleted totals row leaves the table without one,
// so its last data row is not read as totals. Pure.

import { parseRangeBounds } from "agentcalc/internal/formulaRefs";
import { withReferencesShifted, type FormulaHome, type SheetAxisChange } from "agentcalc/internal/referenceShift";
import { isTableSpec } from "agentcalc/internal/tables";
import type { TableSpec } from "agentcalc/internal/types";

const DELETED = "#REF!";

/** Whether the change deletes sheet row `row` (1-based) of the table's own sheet. */
const deletesRow = (change: SheetAxisChange, home: FormulaHome, row: number): boolean =>
  change.sheet === home.sheet && change.axis === "row" && change.kind === "delete" && row >= change.at && row < change.at + change.count;

/** The table's header and totals rows (1-based) as its range reads (trimmed, as tables.ts reads it), or null when it cannot be read. */
function edgeRows(table: TableSpec): { header: number; totals: number | null } | null {
  const bounds = parseRangeBounds(table.range.trim());
  if (bounds === null) return null;
  return { header: bounds.startRow, totals: table.totalsRow === true ? bounds.endRow : null };
}

/** One table after the change, in a list: empty when it is removed. */
function shiftedTable(table: TableSpec, home: FormulaHome, change: SheetAxisChange): TableSpec[] {
  const range = withReferencesShifted(`=${table.range}`, home, change).slice(1);
  const edges = edgeRows(table);
  if (range.trim().endsWith(DELETED) || (edges !== null && deletesRow(change, home, edges.header))) return [];
  const totalsGone = edges !== null && edges.totals !== null && deletesRow(change, home, edges.totals);
  return [{ ...table, range, ...(totalsGone ? { totalsRow: false } : {}) }];
}

/** `tables` (a sheet's, standing on `home.sheet`) after rows or columns change; an entry that is not a table kept as it is. */
export const shiftedTables = (tables: readonly TableSpec[], home: FormulaHome, change: SheetAxisChange): TableSpec[] =>
  tables.flatMap((table) => (isTableSpec(table) ? shiftedTable(table, home, change) : [table]));
