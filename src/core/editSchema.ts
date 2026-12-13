// One edit of a saved workbook in the tool's parameters: the op and the fields each op reads.

import type { JsonSchemaProperty } from "gui-chat-protocol";
import { CONDITIONAL_FORMATS_SCHEMA } from "./conditionalFormatSchema";
import { ACTIVE_FILTER_VIEW_SCHEMA, FILTER_VIEWS_SCHEMA, SLICERS_SCHEMA } from "./filterViewSchema";
import { CELL_NOTES_SCHEMA } from "./cellNoteSchema";
import { VALIDATIONS_SCHEMA } from "./validationSchema";
import { SHEET_LAYOUT_SCHEMA } from "./sheetLayoutSchema";
import { PROTECTION_SCHEMA } from "./protectionSchema";
import { PIVOTS_SCHEMA } from "./pivotSchema";
import { MERGES_SCHEMA, NAMES_SCHEMA, TABLES_SCHEMA, removable, CELL_STYLE_SCHEMA } from "./sheetFieldSchemas";

export const EDIT_SCHEMA: JsonSchemaProperty = {
  type: "object",
  properties: {
    op: {
      type: "string",
      enum: [
        "set",
        "setRows",
        "clear",
        "fill",
        "pasteValues",
        "move",
        "sort",
        "appendRows",
        "addSheet",
        "renameSheet",
        "deleteSheet",
        "setSheet",
        "insertRows",
        "deleteRows",
        "insertColumns",
        "deleteColumns",
        "groupRows",
        "groupColumns",
        "replace",
        "duplicateSheet",
        "moveSheet",
        "removeDuplicates",
        "splitColumn",
        "trimWhitespace",
      ],
    },
    cell: { type: "string" },
    range: { type: "string" },
    from: { type: "string" },
    to: { type: "string" },
    by: {
      type: "array",
      items: {
        type: "object",
        properties: {
          column: { type: "string" },
          descending: { type: "boolean" },
          order: { type: "array", items: { oneOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }] }, minItems: 1 },
          fill: { type: "string" },
          color: { type: "string" },
        },
        required: ["column"],
      },
    },
    sheet: { type: "string" },
    name: { type: "string" },
    find: { type: "string" },
    replacement: { type: "string" },
    matchCase: { type: "boolean" },
    matchEntireCell: { type: "boolean" },
    searchByRegex: { type: "boolean" },
    includeFormulas: { type: "boolean" },
    index: { type: "integer", minimum: 0 },
    delimiter: { type: "string" },
    v: { oneOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }] },
    f: { type: "string" },
    s: { oneOf: [CELL_STYLE_SCHEMA, { type: "null", description: "Removes the cell's style." }] },
    rows: {
      description: "Rows of cells for setRows, appendRows and addSheet; for setSheet, the sheet's row heights and hidden rows as a sheet gives them, or null.",
      oneOf: [{ type: "array", items: { oneOf: [{ type: "array" }, { type: "object" }] } }, { type: "null" }],
    },
    conditionalFormats: removable(CONDITIONAL_FORMATS_SCHEMA),
    filterViews: removable(FILTER_VIEWS_SCHEMA),
    activeFilterView: removable(ACTIVE_FILTER_VIEW_SCHEMA),
    slicers: removable(SLICERS_SCHEMA),
    notes: removable(CELL_NOTES_SCHEMA),
    validations: removable(VALIDATIONS_SCHEMA),
    columns: {
      oneOf: [
        SHEET_LAYOUT_SCHEMA.columns,
        { type: "array", items: { type: "string" }, description: 'removeDuplicates: the column letters compared, such as ["A", "C"].' },
        { type: "null", description: "Removes it from the sheet." },
      ],
    },
    freeze: removable(SHEET_LAYOUT_SCHEMA.freeze),
    hidden: removable(SHEET_LAYOUT_SCHEMA.hidden),
    protection: removable(PROTECTION_SCHEMA),
    merges: removable(MERGES_SCHEMA),
    names: removable(NAMES_SCHEMA),
    tables: removable(TABLES_SCHEMA),
    pivots: removable(PIVOTS_SCHEMA),
  },
  required: ["op"],
};
