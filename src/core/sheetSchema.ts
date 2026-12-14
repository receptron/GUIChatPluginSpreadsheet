// One sheet of a new workbook in the tool's parameters: its cells, the file they load from, and its fields.

import type { JsonSchemaProperty } from "gui-chat-protocol";
import { importLimitsText } from "./importCellBudget";
import { MAX_CSV_MB } from "./csvImport";
import { CSV_DECIMAL_MARKS, CSV_GROUP_SEPARATORS } from "./csvNumbers";
import { MAX_CSV_NA_VALUES } from "./csvOptions";
import { CONDITIONAL_FORMATS_SCHEMA } from "./conditionalFormatSchema";
import { ACTIVE_FILTER_VIEW_SCHEMA, FILTER_VIEWS_SCHEMA, SLICERS_SCHEMA } from "./filterViewSchema";
import { CELL_NOTES_SCHEMA } from "./cellNoteSchema";
import { VALIDATIONS_SCHEMA } from "./validationSchema";
import { SHEET_LAYOUT_SCHEMA } from "./sheetLayoutSchema";
import { PROTECTION_SCHEMA } from "./protectionSchema";
import { PIVOTS_SCHEMA } from "./pivotSchema";
import { ITERATIVE_CALCULATION_SCHEMA } from "./iterationSchema";
import { DATA_TABLES_SCHEMA } from "./dataTableSchema";
import { SCENARIOS_SCHEMA } from "./scenarioSchema";
import { JSON_SHEET_SCHEMA } from "./jsonSchema";
import { PARQUET_SHEET_SCHEMA } from "./parquetToolSchema";
import { MERGES_SCHEMA, NAMES_SCHEMA, TABLES_SCHEMA, CELL_STYLE_SCHEMA, CELL_RUNS_SCHEMA } from "./sheetFieldSchemas";

export const SHEET_SCHEMA: JsonSchemaProperty = {
  type: "object",
  properties: {
    name: {
      type: "string",
      description: "Sheet name (e.g., 'Sales Q1', 'Summary')",
    },
    data: {
      type: "array",
      description:
        'Rows of cells. Each cell is an object with \'v\' (value) and \'f\' (format). Use Excel-style A1 notation in formulas: columns are letters (A, B, C...), rows are 1-based numbers (1, 2, 3...). Values can be text, numbers, dates, or formulas. Examples: [{"v": "Product"}, {"v": 2024, "f": "#,##0"}, {"v": "01/15/2025", "f": "MM/DD/YYYY"}, {"v": "=B2*1.05", "f": "$#,##0.00"}]. Format codes: \'$#,##0.00\' (currency), \'#,##0\' (integer), \'0.00%\' (percent), \'0.00\' (decimal), \'MM/DD/YYYY\' (date), \'DD-MMM-YYYY\' (date), \'YYYY-MM-DD\' (ISO date).',
      items: {
        type: "array",
        description: "Row of cells. Each cell is an object with value and format.",
        items: {
          type: "object",
          description: "Cell object with value and optional format. If value is a string starting with '=', it's treated as a formula.",
          properties: {
            v: {
              oneOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }],
              description:
                "Cell value. Can be text, number, date, or formula (string starting with '='). Examples: 'Revenue', 1500000, '01/15/2025', '=SUM(A1:A10)', '=B2-TODAY()'. Date strings like '01/15/2025' are automatically parsed to date serial numbers.",
            },
            f: {
              type: "string",
              description:
                "Optional format code for displaying the value. Common formats: '$#,##0.00' (currency), '#,##0' (integer), '0.00%' (percent), '0.00' (decimal), 'MM/DD/YYYY' (date), 'DD-MMM-YYYY' (date), 'YYYY-MM-DD' (ISO date)",
            },
            s: CELL_STYLE_SCHEMA,
            runs: CELL_RUNS_SCHEMA,
          },
          required: ["v"],
        },
      },
    },
    csv: {
      type: "object",
      description: `Optional, in place of data: load the sheet's cells from CSV or TSV, e.g. {"file": "artifacts/data/sales.csv"} or {"text": "Region,Sales\\nEast,100\\n"}. Row 1 is the file's first row (its header, if it has one). Quoting follows RFC 4180. A plain number becomes a number and TRUE/FALSE a logical; a date stays its text, which reads as a date; a code with a leading zero (007) or a whole number with more digits than a number keeps exactly (a 20-digit ID) stays text, as does anything else; a field starting with = is a formula, and one starting with an apostrophe before = + - or @ (as spreadsheets guard exported text) is the text after the apostrophe. Formulas on other sheets can read it like any sheet. At most ${importLimitsText()} are loaded; the reply gives the rows and columns loaded, and says when a file was cut short. A file's encoding is detected (UTF-8, with or without a byte-order mark, UTF-16 by its mark, else Shift_JIS as Japanese Excel saves it) and the reply says which was read. Options as pandas read_csv names them read files from other locales and reports: e.g. {"file": "artifacts/data/uriage.csv", "encoding": "cp932", "decimal": ",", "thousands": ".", "naValues": ["N/A", "-"], "skipRows": 2, "header": 1}.`,
      properties: {
        file: {
          type: "string",
          description: `A .csv, .tsv or .txt file under artifacts/ in the workspace, e.g. artifacts/data/sales.csv (at most ${MAX_CSV_MB} MB). Give file or text, not both.`,
        },
        text: { type: "string", description: "The CSV text itself, for data you already hold." },
        delimiter: {
          type: "string",
          enum: [",", "\t", ";", "|"],
          description: "Optional. The field separator; detected from the first row taken when left out (a .tsv file is tab-separated).",
        },
        encoding: {
          type: "string",
          description:
            'Optional, for file only. The file\'s encoding, e.g. "utf-8", "shift_jis" or "cp932" (Japanese Excel), "windows-1252", "euc-jp"; detected when left out.',
        },
        decimal: {
          type: "string",
          enum: [...CSV_DECIMAL_MARKS],
          description: 'Optional. The decimal mark of numbers in the file: "." (default) or "," (1.234,56).',
        },
        thousands: {
          type: "string",
          enum: [...CSV_GROUP_SEPARATORS],
          description:
            "Optional. The separator between groups of three digits (1,234 or 1.234 or 1 234), other than decimal; numbers are read without one by default.",
        },
        naValues: {
          type: "array",
          items: { type: "string" },
          maxItems: MAX_CSV_NA_VALUES,
          description:
            'Optional. Fields that mark a missing value, e.g. ["N/A", "-", "なし"]; such a field becomes an empty cell. An empty field is always empty.',
        },
        skipRows: {
          type: "integer",
          minimum: 0,
          description: "Optional. How many rows at the top of the file to leave out (a title, notes above the table).",
        },
        header: {
          type: "integer",
          minimum: 1,
          description:
            "Optional. The row holding the column names, counted from 1 after skipRows; rows above it are left out and its fields stay text (a heading 2024 stays a heading). Without it, row 1 is read like any row.",
        },
        comment: {
          type: "string",
          description:
            'Optional. A character that starts a comment, e.g. "#": a line starting with it is left out, and elsewhere outside quotes it ends the line. Lines left out by skipRows count before comment lines are dropped; header counts after.',
        },
        skipFooter: {
          type: "integer",
          minimum: 0,
          description:
            'Optional. How many rows at the end of the file to leave out (a "Total" line, notes below the table); empty lines at the end go first (with fwf, they count).',
        },
        fwf: {
          type: "object",
          description:
            'Optional. Read fixed-width text (bank and mainframe statements) instead of delimited text, as pandas read_fwf reads it: {"colspecs": [[0, 8], [8, 20], [20, 32]]} gives each column\'s characters [from, to) counted from 0 (to null for the rest of the line), {"widths": [8, 12, 12]} their widths from the start of the line, and {} or {"colspecs": "infer"} finds them from the first inferRows lines (100 by default) after skipRows. Each field is stripped of spaces and tabs, a line with no field is left out, and the other options apply as for CSV; delimiter does not.',
          properties: {
            colspecs: {
              oneOf: [
                {
                  type: "array",
                  items: { type: "array", items: { oneOf: [{ type: "integer", minimum: 0 }, { type: "null" }] }, minItems: 2, maxItems: 2 },
                },
                { type: "string", enum: ["infer"] },
              ],
            },
            widths: { type: "array", items: { type: "integer", minimum: 1 } },
            inferRows: { type: "integer", minimum: 1 },
          },
        },
      },
    },
    json: JSON_SHEET_SCHEMA,
    parquet: PARQUET_SHEET_SCHEMA,
    conditionalFormats: CONDITIONAL_FORMATS_SCHEMA,
    filterViews: FILTER_VIEWS_SCHEMA,
    activeFilterView: ACTIVE_FILTER_VIEW_SCHEMA,
    slicers: SLICERS_SCHEMA,
    notes: CELL_NOTES_SCHEMA,
    validations: VALIDATIONS_SCHEMA,
    ...SHEET_LAYOUT_SCHEMA,
    protection: PROTECTION_SCHEMA,
    merges: MERGES_SCHEMA,
    arrayFormulas: {
      type: "array",
      description:
        'Optional; written when an .xlsx is opened, and kept as it is when the sheet is written back. Legacy array formulas (Ctrl+Shift+Enter), each an A1 range such as "C2:C5" whose top-left cell holds the formula and whose other cells are blank: the answer fills exactly that range, as Excel fits it (one value repeated, one row repeated down, one column across, #N/A past its size), instead of spilling. A new formula needs none: it spills.',
      items: { type: "string" },
    },
    functions: {
      type: "array",
      description:
        "Optional. Functions this workbook defines, for an analysis no built-in function does (a moving average, a custom score). A formula on any sheet calls one by name, e.g. =MOVING.AVG(B2:B100, 7), and it recalculates like any formula. Each is a JavaScript function body (at most 20,000 characters) run in a sandbox with no network, files, DOM, timers or regular expressions (use REGEXTEST, REGEXEXTRACT or REGEXREPLACE in a formula instead), at most 50 ms per call. A range argument arrives as rows of cells (an array of arrays; a blank cell is null); a single cell and any other argument as its value. A whole column (A:A) arrives as the rows its sheet's data reaches. Return a number, text or true/false, or a table as an array of rows ([[1, 2], [3, 4]]; a flat array is one column), which spills from the cell; anything else, a thrown error or a time-out shows as an error in the cell.",
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: "Letters and digits, parts joined by dots (MOVING.AVG). Not the name of a built-in function." },
          params: { type: "array", items: { type: "string" }, description: 'Parameter names, in call order, e.g. ["values", "n"].' },
          body: {
            type: "string",
            description:
              "The function body, e.g. \"const xs = values.flat().filter((v) => typeof v === 'number'); const tail = xs.slice(-n); return tail.reduce((a, b) => a + b, 0) / tail.length;\"",
          },
          description: { type: "string", description: "What it computes." },
        },
        required: ["name", "params", "body"],
      },
    },
    names: NAMES_SCHEMA,
    tables: TABLES_SCHEMA,
    pivots: PIVOTS_SCHEMA,
    iterativeCalculation: ITERATIVE_CALCULATION_SCHEMA,
    dataTables: DATA_TABLES_SCHEMA,
    scenarios: SCENARIOS_SCHEMA,
  },
  required: ["name"],
};
