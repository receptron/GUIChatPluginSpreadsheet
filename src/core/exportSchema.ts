// The `export` argument of the tool's schema: files a call writes once the workbook is made or edited (exportRequest.ts).

import { MAX_EXPORTS } from "./exportRequest";

export const EXPORT_SCHEMA = {
  type: "array",
  maxItems: MAX_EXPORTS,
  description:
    'Optional, on a new workbook or with path: files to write once the workbook is made or edited, so the user gets them in the workspace. An .xlsx file holds the whole workbook, exactly as the card\'s Excel button downloads it (formulas with their answers, styles, tables); a .csv file holds one sheet\'s calculated values, as its CSV button downloads it. A file already there is written over, and the reply names each file. E.g. [{"file": "artifacts/out/clean.csv", "sheet": "Clean"}, {"file": "artifacts/out/report.xlsx"}].',
  items: {
    type: "object",
    properties: {
      file: { type: "string", description: "An .xlsx or .csv file under artifacts/ in the workspace, e.g. artifacts/out/report.xlsx." },
      sheet: { type: "string", description: "For a .csv file: the sheet to write; may be left out when the workbook has one sheet." },
    },
    required: ["file"],
  },
};
