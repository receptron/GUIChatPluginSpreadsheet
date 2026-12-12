/**
 * The tool schema of a sheet's `columns`, `rows` and `freeze` (read by sheetLayout.ts).
 */

import { DEEPEST_OUTLINE_LEVEL, TALLEST_ROW_PX, WIDEST_COLUMN_PX } from "./sheetLayout";
import { VERY_HIDDEN } from "./sheetVisibility";

const HIDDEN = {
  type: "boolean",
  description: "true hides it on the card and in the Excel download; SUBTOTAL 101–111 and AGGREGATE's odd options leave hidden rows out.",
};

const LEVEL = {
  type: "integer",
  minimum: 0,
  maximum: DEEPEST_OUTLINE_LEVEL,
  description: `The outline level Excel's Group gives it, 1 to ${DEEPEST_OUTLINE_LEVEL} (0 for none); a collapsed group's rows or columns are also hidden.`,
};

const COLLAPSED = { type: "boolean", description: "true on the row below, or the column right of, a group shown collapsed, as Excel marks it." };

export const SHEET_LAYOUT_SCHEMA = {
  columns: {
    type: "array",
    description: `Optional. Column widths and hidden columns, e.g. [{"column": "A", "width": 180}, {"column": "D:E", "hidden": true}]. A later entry wins over an earlier one for what it sets. Width is in pixels (at most ${WIDEST_COLUMN_PX}); a column without one is sized to its content.`,
    items: {
      type: "object",
      properties: {
        column: { type: "string", description: 'A column or span of columns: "C" or "C:E".' },
        width: { type: "number", description: "The width in pixels, e.g. 120." },
        hidden: HIDDEN,
        level: LEVEL,
        collapsed: COLLAPSED,
      },
      required: ["column"],
    },
  },
  rows: {
    type: "array",
    description: `Optional. Row heights and hidden rows, e.g. [{"row": "8:12", "hidden": true}, {"row": 1, "height": 32}]. Rows are numbered from 1 as in A1 references; a later entry wins over an earlier one. Height is in pixels (at most ${TALLEST_ROW_PX}).`,
    items: {
      type: "object",
      properties: {
        row: { oneOf: [{ type: "number" }, { type: "string" }], description: 'A row number or span of rows: 5 or "5:9".' },
        height: { type: "number", description: "The height in pixels, e.g. 28." },
        hidden: HIDDEN,
        level: LEVEL,
        collapsed: COLLAPSED,
      },
      required: ["row"],
    },
  },
  freeze: {
    type: "object",
    description:
      'Optional. Frozen panes: how many top rows and left columns stay in view while the sheet scrolls, e.g. {"rows": 1, "columns": 1} keeps the header row and the label column. The card always keeps the first row in view.',
    properties: {
      rows: { type: "number", description: "Top rows to freeze, 0 for none." },
      columns: { type: "number", description: "Left columns to freeze, 0 for none." },
    },
  },
  hidden: {
    oneOf: [{ type: "boolean" }, { type: "string", enum: [VERY_HIDDEN] }],
    description: `Optional. true hides the sheet as Excel's Hide does, "${VERY_HIDDEN}" as only VBA shows it again; kept through an .xlsx. At least one sheet stays shown. The card still shows a hidden sheet.`,
  },
};
