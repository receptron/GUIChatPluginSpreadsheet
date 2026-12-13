/**
 * The tool schema of a sheet's `dataTables` (read by engine/dataTables.ts).
 */

import { DATA_TABLE_LIMITS } from "agentcalc/internal/dataTables";

export const DATA_TABLES_SCHEMA = {
  type: "array",
  description: `Optional. What-if data tables drawn into this sheet's cells, as Excel's What-If Analysis > Data Table makes them, recalculated with the model. "range" is the block Excel's dialog selects, formulas and the values to substitute included. With "columnInput" only: values down the block's first column, formulas along its first row (from the second cell); each result is the formula above it with the value on its left written into the input cell. With "rowInput" only: values along the first row, formulas down the first column. With both: one formula in the top-left cell, "rowInput"'s values along the first row and "columnInput"'s down the first column. E.g. rates in C3:C5, =PMT(B3/12,B4,-B5) in D2 and {"range": "C2:D5", "columnInput": "B3"} fill D3:D5 with each rate's payment. Input cells are on this sheet, outside the block; the result cells must be blank. At most ${DATA_TABLE_LIMITS.results} results a table and ${DATA_TABLE_LIMITS.substitutions} calculations (one per value, or per pair with two inputs) a workbook; the reply names a table not drawn.`,
  items: {
    type: "object",
    properties: {
      range: { type: "string", description: 'The whole block, e.g. "C2:D5".' },
      rowInput: { type: "string", description: "The cell the first row's values are written into, e.g. B4." },
      columnInput: { type: "string", description: "The cell the first column's values are written into, e.g. B3." },
    },
    required: ["range"],
  },
};
