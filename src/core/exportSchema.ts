// The `export` argument of the tool's schema: files a call writes once the workbook is made or edited (exportRequest.ts).

import { MAX_EXPORTS } from "./exportRequest";

export const EXPORT_SCHEMA = {
  type: "array",
  maxItems: MAX_EXPORTS,
  description:
    'Optional, on a new workbook or with path: files to write once the workbook is made or edited, so the user gets them in the workspace. An .xlsx file holds the whole workbook, exactly as the card\'s Excel button downloads it (formulas with their answers, styles, tables); an .ods file holds the whole workbook as its ODS button downloads it, for LibreOffice (values, formulas in OpenFormula, number formats, merged cells, column widths, hidden rows and columns, names; no styles, notes or tables), and the reply names what it could not keep; a .csv file holds one sheet\'s calculated values, as its CSV button downloads it; a .json file holds one sheet as pandas to_json writes it with orient "records", row 1 giving the keys and each row below one record (numbers at 10 decimal places, a date as its milliseconds since 1970, a blank as null), and a .jsonl or .ndjson file the same records as JSON Lines. A file already there is written over, and the reply names each file. E.g. [{"file": "artifacts/out/clean.csv", "sheet": "Clean"}, {"file": "artifacts/out/report.xlsx"}, {"file": "artifacts/out/rows.jsonl", "sheet": "Clean"}].',
  items: {
    type: "object",
    properties: {
      file: {
        type: "string",
        description:
          "An .xlsx, .ods, .csv, .json, .jsonl or .ndjson file under artifacts/ in the workspace (a JSON one not in artifacts/spreadsheets/), e.g. artifacts/out/report.xlsx.",
      },
      sheet: { type: "string", description: "For a .csv or JSON file: the sheet to write; may be left out when the workbook has one sheet." },
    },
    required: ["file"],
  },
};
