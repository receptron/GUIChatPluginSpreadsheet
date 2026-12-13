// A sheet's data tables after rows or columns are inserted or deleted, moved as the cells they name move:
// the block grows, shrinks or moves as a range in a formula does, and the table is removed once its block is
// deleted; an input cell moves with its cell and is `#REF!` once deleted, so the reply names the table. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { withReferencesShifted, type FormulaHome, type SheetAxisChange } from "agentcalc/internal/referenceShift";

const DELETED = "#REF!";
const PLACES = ["rowInput", "columnInput"] as const;

/** Reference text moved as a formula's reference would be; anything that is not text kept as it is. */
const shifted = (raw: unknown, home: FormulaHome, change: SheetAxisChange): unknown =>
  typeof raw === "string" ? withReferencesShifted(`=${raw}`, home, change).slice(1) : raw;

/** One table after the change, in a list; an empty list when its block is deleted. An entry that is not an object is kept. */
function shiftedTable(table: unknown, home: FormulaHome, change: SheetAxisChange): unknown[] {
  if (!isRecord(table)) return [table];
  const range = shifted(table["range"], home, change);
  if (typeof range === "string" && range !== table["range"] && range.trim().endsWith(DELETED)) return [];
  const inputs = PLACES.filter((place) => place in table).map((place) => [place, shifted(table[place], home, change)]);
  return [{ ...table, ...("range" in table ? { range } : {}), ...Object.fromEntries(inputs) }];
}

/** `raw` (a sheet's `dataTables`, standing on `home.sheet`) after rows or columns change; anything not a list kept as it is. */
export function shiftedDataTables(raw: unknown, home: FormulaHome, change: SheetAxisChange): unknown {
  return Array.isArray(raw) ? raw.flatMap((table) => shiftedTable(table, home, change)) : raw;
}
