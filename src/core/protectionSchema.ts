/**
 * The tool schema of a sheet's `protection` (read by sheetProtection.ts).
 */

import { PROTECTED_ACTIONS } from "./sheetProtection";

export const PROTECTION_SCHEMA = {
  oneOf: [
    { type: "boolean" },
    {
      type: "object",
      properties: {
        unlocked: { type: "array", items: { type: "string" }, description: 'Ranges the person may still edit, A1 on this sheet, e.g. ["B2:B5", "D2"].' },
        allow: {
          type: "array",
          items: { type: "string", enum: [...PROTECTED_ACTIONS] },
          description: "What the protected sheet still allows, as Excel's Protect Sheet options; a delete is still refused while a deleted cell is locked.",
        },
      },
    },
  ],
  description:
    'Optional. Protect the sheet as Excel does: every cell is locked except those in "unlocked", so the person can fill in the inputs in the View but not type over formulas, e.g. {"unlocked": ["B1:B3"]}; true locks every cell. Your own tool calls still write any cell, but inserting or deleting rows or columns is refused, for you as in the View, unless "allow" lists it; "pivotTables" lets the person change the pivot tables of this sheet in the View. The Excel download keeps it (no password).',
};
