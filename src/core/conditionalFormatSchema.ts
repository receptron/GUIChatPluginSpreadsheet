/**
 * The tool schema of a sheet's `conditionalFormats` (read by conditionalFormat.ts).
 */

const THRESHOLD = {
  type: "object",
  description: 'A point of a colour scale or data bar: {"type": "min"}, {"type": "max"}, or {"type": "number" | "percent" | "percentile", "value": 50}.',
  properties: {
    type: { type: "string", enum: ["min", "max", "number", "percent", "percentile"] },
    value: { type: "number" },
  },
  required: ["type"],
};

const RULE_STYLE = {
  type: "object",
  description: "What a highlight rule draws: any of fill, color (#RRGGBB, #RGB or black, white, red, green, blue, yellow, cyan, magenta), bold, italic.",
  properties: { fill: { type: "string" }, color: { type: "string" }, bold: { type: "boolean" }, italic: { type: "boolean" } },
};

export const CONDITIONAL_FORMATS_SCHEMA = {
  type: "array",
  description:
    'Optional. Conditional formats, highest priority first, as in Excel: where rules overlap the first one\'s fill/color/bold/italic win, and "stopIfTrue" keeps lower rules off the cells it holds for. Each has "range" (A1 on this sheet, e.g. "C2:C20") and "type": "cellValue" (operator > >= < <= = <> between notBetween, value, value2), "formula" (true for the range\'s top-left cell, e.g. "=$D2>$C2"; relative references move per cell), "containsText" (text), "top"/"bottom" (rank, percent), "aboveAverage", "belowAverage", "duplicate", "unique", "colorScale" (colors: two or three, stops), "dataBar" (color, min, max).',
  items: {
    type: "object",
    properties: {
      range: { type: "string" },
      type: {
        type: "string",
        enum: ["cellValue", "formula", "containsText", "top", "bottom", "aboveAverage", "belowAverage", "duplicate", "unique", "colorScale", "dataBar"],
      },
      operator: { type: "string", enum: [">", ">=", "<", "<=", "=", "<>", "between", "notBetween"] },
      value: { oneOf: [{ type: "number" }, { type: "string" }], description: 'A number, text, or a formula such as "=$B$1".' },
      value2: { oneOf: [{ type: "number" }, { type: "string" }] },
      formula: { type: "string" },
      text: { type: "string" },
      rank: { type: "number", description: "How many (or what percent with percent: true); 10 when left out." },
      percent: { type: "boolean" },
      colors: { type: "array", items: { type: "string" }, description: "Low to high; red-yellow-green when left out." },
      stops: { type: "array", items: THRESHOLD, description: "One per colour; lowest, 50th percentile, highest when left out." },
      color: { type: "string", description: "The data bar's colour." },
      min: THRESHOLD,
      max: THRESHOLD,
      style: RULE_STYLE,
      stopIfTrue: { type: "boolean" },
    },
    required: ["range", "type"],
  },
};
