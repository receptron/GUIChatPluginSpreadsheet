// The profile's total-row check against numpy, over the tables tests/tools/generate_total_rows_reference.py
// drew: the same rows found, each with the same rows summed and the same columns.

import assert from "node:assert/strict";
import { totalRows } from "../../src/core/totalRows.ts";
import { describeReference, isCellTable, pandasReference } from "../engine/pandasReference.ts";

interface ExpectedTotal {
  index: number;
  label: string | null;
  summed: number[];
  overTotals: boolean;
  cols: number[];
}

interface TotalsCase {
  table: (number | string | null)[][];
  totals: ExpectedTotal[];
}

const isTotalsCase = (value: unknown): value is TotalsCase =>
  typeof value === "object" && value !== null && "table" in value && isCellTable(value.table) && "totals" in value && Array.isArray(value.totals);

const reference = pandasReference("total-rows-reference.json", isTotalsCase);

/** The table as the profile reads it: one data row per row from sheet row 0, each cell typed. */
function tableOf(rows: (number | string | null)[][]): Parameters<typeof totalRows>[0] {
  const width = rows.reduce((widest, row) => Math.max(widest, row.length), 0);
  const columns = Array.from({ length: width }, (_, col) => ({
    col,
    cells: rows.map((row) => ({ value: row[col] ?? "", blank: (row[col] ?? null) === null, formula: false, date: false })),
  }));
  return { rows: rows.map((_, index) => index), columns };
}

describeReference(
  "Total rows against numpy's nansum",
  reference,
  ({ table }) => JSON.stringify(table),
  ({ table, totals }) => {
    const found = totalRows(tableOf(table)).map(({ row, label, summed, overTotals, cols }) => ({ index: row, label, summed, overTotals, cols }));
    assert.deepEqual(found, totals);
  },
);
