/**
 * The tool schema of a sheet's `pivots` (read by engine/pivotTables.ts).
 */

import { PIVOT_FUNCTIONS } from "../engine/pivotTables";

const FIELD_NAMES = { type: "array", items: { type: "string" } };

export const PIVOTS_SCHEMA = {
  type: "array",
  description:
    'Optional. Pivot tables drawn on this sheet, recalculated whenever their source changes. Each has "source" (a range whose first row names the fields, e.g. "Data!A1:E500"; blank edges are trimmed), "at" (the top-left cell on this sheet, which must be empty, with room right and below), "rows" (field names), optional "columns" (field names) and "values" ([{"field": "Sales", "function": "SUM"}, {"field": "Price", "function": "AVERAGE"}], each with its own function, SUM when left out), and optional "filters" (report filters, [{"field": "Year", "items": [2024]}]: only source rows whose field holds one of the items are counted; "items" left out keeps all; shown above the table). It is drawn as PIVOTBY draws it: field headers, subtotals, grand totals. Read a number out of it with GETPIVOTDATA, e.g. =GETPIVOTDATA("Sales", $H$2, "Region", "East", "Quarter", "Q1").',
  items: {
    type: "object",
    properties: {
      source: { type: "string" },
      at: { type: "string" },
      rows: FIELD_NAMES,
      columns: FIELD_NAMES,
      values: {
        type: "array",
        items: {
          type: "object",
          properties: { field: { type: "string" }, function: { type: "string", enum: [...PIVOT_FUNCTIONS] } },
          required: ["field"],
        },
      },
      filters: {
        type: "array",
        items: {
          type: "object",
          properties: { field: { type: "string" }, items: { type: "array", items: { oneOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }] } } },
          required: ["field"],
        },
      },
    },
    required: ["source", "at", "rows", "values"],
  },
};
