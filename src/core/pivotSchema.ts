/**
 * The tool schema of a sheet's `pivots` (read by engine/pivotTables.ts).
 */

import { PIVOT_FUNCTIONS, DATE_GROUPS, SHOW_VALUES_AS } from "agentcalc/internal/pivotSpec";

const AXIS_FIELDS = {
  type: "array",
  items: {
    oneOf: [
      { type: "string" },
      { type: "object", properties: { field: { type: "string" }, group: { type: "string", enum: [...DATE_GROUPS] } }, required: ["field"] },
    ],
  },
};

export const PIVOTS_SCHEMA = {
  type: "array",
  description:
    'Optional. Pivot tables drawn on this sheet, recalculated whenever their source changes. Each has "source" (a range whose first row names the fields, e.g. "Data!A1:E500"; blank edges are trimmed), "at" (the top-left cell on this sheet, which must be empty, with room right and below), "rows" (field names), optional "columns" (field names) and "values" ([{"field": "Sales", "function": "SUM"}, {"field": "Price", "function": "AVERAGE"}], each with its own function, SUM when left out; add "showAs": "percentOfGrandTotal", "percentOfColumnTotal" or "percentOfRowTotal" to show each cell as a share of that total, as Excel\'s Show Values As does, or "runningTotalIn" with "baseField" (a row or column field), or "differenceFrom" / "percentDifferenceFrom" with "baseField" and "baseItem" (one of its items, "(previous)" or "(next)")), and optional "filters" (report filters, [{"field": "Year", "items": [2024]}]: only source rows whose field holds one of the items are counted; "items" left out keeps all; shown above the table). A row or column field holding dates may be grouped: {"field": "Date", "group": "year"|"quarter"|"month"} shows each date as its year (2024), quarter ("2024-Q1") or month ("2024-01"); a cell that is no date stays as it is. It is drawn as PIVOTBY draws it: field headers, subtotals, grand totals. Read a number out of it with GETPIVOTDATA, e.g. =GETPIVOTDATA("Sales", $H$2, "Region", "East", "Quarter", "Q1").',
  items: {
    type: "object",
    properties: {
      source: { type: "string" },
      at: { type: "string" },
      rows: AXIS_FIELDS,
      columns: AXIS_FIELDS,
      values: {
        type: "array",
        items: {
          type: "object",
          properties: {
            field: { type: "string" },
            function: { type: "string", enum: [...PIVOT_FUNCTIONS] },
            showAs: { type: "string", enum: [...SHOW_VALUES_AS] },
            baseField: { type: "string" },
            baseItem: { oneOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }] },
          },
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
