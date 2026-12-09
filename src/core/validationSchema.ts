/**
 * The tool schema of a sheet's `validations` (read by dataValidation.ts).
 */

const BOUND = { oneOf: [{ type: "number" }, { type: "string" }], description: 'A number, or a formula such as "=$B$1" or "=DATE(2025,1,1)".' };

export const VALIDATIONS_SCHEMA = {
  type: "array",
  description:
    'Optional. Data validation: which values the inputs a person may change take, as Excel\'s Data Validation. The card\'s editor offers a list\'s values as a dropdown and a checkbox rule as a checkbox, and checks a typed value. Each has "range" (A1 on this sheet, e.g. "B2:B10") and "type": "list" (values, or source such as "=Lists!$A$2:$A$5"), "checkbox" (TRUE or FALSE), "wholeNumber", "decimal", "date" or "textLength" (operator, value, value2), or "custom" (formula, true for the range\'s top-left cell, e.g. "=B2<=C2"). A cell takes one rule: one overlapping an earlier rule is left out.',
  items: {
    type: "object",
    properties: {
      range: { type: "string" },
      type: { type: "string", enum: ["list", "checkbox", "wholeNumber", "decimal", "date", "textLength", "custom"] },
      values: { type: "array", items: { oneOf: [{ type: "string" }, { type: "number" }] }, description: 'A list\'s choices, e.g. ["Low", "Base", "High"].' },
      source: { type: "string", description: "A list's choices read from a range instead." },
      operator: { type: "string", enum: ["between", "notBetween", "=", "<>", ">", ">=", "<", "<="], description: "between when left out." },
      value: BOUND,
      value2: BOUND,
      formula: { type: "string" },
      message: { type: "string", description: "Shown when the cell is picked, e.g. what to enter." },
      error: { type: "string", description: "Shown when a value is refused." },
      reject: { type: "boolean", description: "true (the default) refuses a value the rule does not allow; false lets it in and flags it." },
      allowBlank: { type: "boolean", description: "true (the default) lets a cell be left blank." },
    },
    required: ["range", "type"],
  },
};
