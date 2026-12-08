/**
 * The tool schema of a sheet's `protection` (read by sheetProtection.ts).
 */

export const PROTECTION_SCHEMA = {
  oneOf: [
    { type: "boolean" },
    {
      type: "object",
      properties: {
        unlocked: { type: "array", items: { type: "string" }, description: 'Ranges the person may still edit, A1 on this sheet, e.g. ["B2:B5", "D2"].' },
      },
    },
  ],
  description:
    'Optional. Protect the sheet as Excel does: every cell is locked except those in "unlocked", so the person can fill in the inputs in the View but not type over formulas, e.g. {"unlocked": ["B1:B3"]}; true locks every cell. Your own tool calls still write any cell. The Excel download keeps it (no password).',
};
