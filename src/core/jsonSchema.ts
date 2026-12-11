// The tool schema of a sheet's `json` (jsonImport.ts reads it).

import { MAX_CSV_MB } from "./csvImport";
import { importLimitsText } from "./importCellBudget";

export const JSON_SHEET_SCHEMA = {
  type: "object",
  description: `Optional, in place of data: load the sheet's cells from JSON records, e.g. an API dump, flattened as pandas json_normalize does: {"file": "artifacts/data/events.jsonl"} or {"text": "[{\\"id\\": 1, \\"user\\": {\\"name\\": \\"a\\"}}]"}. Row 1 holds the column names, nested keys joined with sep (user.name), then a row per record; a missing key or null is a blank cell, a text stays text, and a list is kept as its JSON text (["p","q"]). At most ${importLimitsText()} are loaded; the reply says when records were left out.`,
  properties: {
    file: {
      type: "string",
      description: `A .json, .jsonl or .ndjson file under artifacts/ in the workspace, read as UTF-8 (at most ${MAX_CSV_MB} MB). Give file or text, not both.`,
    },
    text: { type: "string", description: "The JSON text itself, for data you already hold." },
    lines: {
      type: "boolean",
      description:
        "Optional. JSON Lines: one record per line (blank lines skipped). True by default for a .jsonl or .ndjson file; otherwise the JSON is a list of records, or one object.",
    },
    sep: { type: "string", description: 'Optional. What joins a nested key to its parent\'s: "." by default.' },
    maxLevel: {
      type: "integer",
      minimum: 0,
      description: "Optional. How many levels of nested objects are flattened (0: none); deeper objects are kept as their JSON text. All levels by default.",
    },
  },
};
