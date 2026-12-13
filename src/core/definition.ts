/**
 * Spreadsheet Tool Definition (Schema)
 */

import type { JsonSchemaProperty, ToolDefinition } from "gui-chat-protocol";
import { MAX_XLSX_MB } from "./xlsxImport";
import { importLimitsText } from "./importCellBudget";
import { MAX_RANGE_CELLS } from "./rangeValues";
import { VALUES_RANGES } from "./rangeValuesNote";
import { VALUES_CELLS } from "./rangeValuesText";
import { MAX_CSV_MB } from "./csvImport";
import { CSV_DECIMAL_MARKS, CSV_GROUP_SEPARATORS } from "./csvNumbers";
import { MAX_CSV_NA_VALUES } from "./csvOptions";
import { DATE_ORDERS } from "./workbookSettings";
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
import { EXPORT_SCHEMA } from "./exportSchema";

export const TOOL_NAME = "presentSpreadsheet";

const MERGES_SCHEMA = {
  type: "array",
  description:
    "Optional. Blocks of cells merged into one, as Excel's Merge & Center does, each an A1 range on this sheet: [\"A1:D1\"] for a title across four columns. Write the value in the block's top-left cell; its other cells are blank (a value written there is dropped, and the reply says so). Merges may not overlap. Sorting and filtering are off on a sheet with a block merged across rows.",
  items: { type: "string" },
};

const NAMES_SCHEMA = {
  type: "array",
  description:
    'Optional. Defined names (Excel\'s Name Manager), so formulas read as what they mean: =SUM(Sales), =Price*(1+TaxRate), =TAX(B2). A name refers to a range or cell ("=Data!$B$2:$B$100"), a constant ("=0.08"), a formula ("=SUM(Data!$B$2:$B$100)") or a LAMBDA ("=LAMBDA(x, x*(1+TaxRate))"), which formulas call like a function and which may call itself. Write the sheet in a reference; one without a sheet is on this sheet. A name is a letter or _ followed by letters, digits, . and _, not a cell reference such as A1 or R1C1, not R or C, TRUE or FALSE; names ignore case. Workbook names are seen from every sheet; a "sheet" name only from this sheet, where it wins over a workbook name of the same spelling, and from another sheet as Sheet!Name. To remove a name, leave it out. The reply lists the names (a long list is cut short with a count) and any that cannot be used; a formula using an undefined name shows #NAME?.',
  items: {
    type: "object",
    properties: {
      name: { type: "string", description: "The name, e.g. TaxRate." },
      refersTo: { type: "string", description: 'What it refers to, starting with "=", e.g. "=Inputs!$B$1".' },
      scope: { type: "string", enum: ["workbook", "sheet"], description: 'Optional. "workbook" (the default) or "sheet".' },
      comment: { type: "string", description: "Optional. What it stands for." },
    },
    required: ["name", "refersTo"],
  },
};

const TABLES_SCHEMA = {
  type: "array",
  description:
    "Optional. Excel tables on this sheet (Insert > Table), so formulas name data by column: =SUM(Sales[Amount]), =[@Price]*[@Qty] in the table's own rows, =Sales[[#Totals],[Amount]]. A table's range starts with its header row, whose cells are the column names; with totalsRow its last row is the totals row. Sales or Sales[#Data] is the data rows, Sales[#All] the whole table, Sales[#Headers] and Sales[#Totals] those rows, Sales[[Jan]:[Dec]] a span of columns, Sales[@Amount] the Amount on the formula's own row; a column name with spaces or symbols goes in double brackets: Sales[[Unit Price]]. Formulas on any sheet can use a table. To add rows, widen range; every formula on the table follows. A name is a letter or _ followed by letters, digits, . and _, not a cell reference; names ignore case. The reply lists each table with its columns, and any that cannot be used.",
  items: {
    type: "object",
    properties: {
      name: { type: "string", description: "The table name, e.g. Sales." },
      range: { type: "string", description: "Its cells on this sheet, header row first, e.g. A1:D20." },
      totalsRow: { type: "boolean", description: "Optional. Whether the range's last row is a totals row." },
    },
    required: ["name", "range"],
  },
};

/** A sheet field as a setSheet edit takes it: the value a sheet gives, or null to remove it. */
const removable = (schema: JsonSchemaProperty): JsonSchemaProperty => ({ oneOf: [schema, { type: "null", description: "Removes it from the sheet." }] });

const BORDER_LINE = { type: "string", enum: ["thin", "medium", "thick", "double"] };

const CELL_STYLE_SCHEMA = {
  type: "object",
  description:
    'Optional cell style, e.g. {"bold": true, "fill": "#FFF2CC", "border": {"bottom": "thin"}}. A colour is #RRGGBB, #RGB or black, white, red, green, blue, yellow, cyan, magenta.',
  properties: {
    bold: { type: "boolean" },
    italic: { type: "boolean" },
    wrap: { type: "boolean", description: "Wrap long text onto several lines." },
    color: { type: "string", description: "Text colour." },
    fill: { type: "string", description: "Background colour." },
    align: { type: "string", enum: ["left", "center", "right"] },
    valign: { type: "string", enum: ["top", "middle", "bottom"] },
    border: {
      description: "One line style for all four sides, or a line style per side.",
      oneOf: [BORDER_LINE, { type: "object", properties: { top: BORDER_LINE, right: BORDER_LINE, bottom: BORDER_LINE, left: BORDER_LINE } }],
    },
  },
};

export const TOOL_DEFINITION: ToolDefinition = {
  type: "function",
  name: TOOL_NAME,
  description: "Display an Excel-like spreadsheet with formulas and calculations.",
  parameters: {
    type: "object",
    properties: {
      title: {
        type: "string",
        description: "Title for the spreadsheet",
      },
      sheets: {
        type: "array",
        description:
          "Sheets to render as spreadsheet tabs. Each sheet includes a name and either a 2D array of cells (rows x columns) in data, csv to load its cells from a CSV or TSV file, json to load them from JSON or JSON Lines records, or parquet to load them from a Parquet file. May be left out when xlsx opens a workbook. This is for a new workbook: to change a workbook already saved, give path and edits instead.",
        items: {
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
        },
      },
      xlsx: {
        type: "object",
        description: `Optional: open an Excel workbook the user gave, e.g. {"file": "artifacts/uploads/budget.xlsx"}, instead of retyping its cells. Every worksheet becomes a sheet, in order and with its name, keeping values, formulas (which recalculate here), number formats, cell styles (bold, italic, colours, borders, alignment), notes and threaded comments, conditional formats, data validation, merged cells and the sheet layout (column widths, row heights, hidden rows and columns, outline levels, frozen panes) and hidden sheets, both from .xlsx and .xlsm files, Excel tables (as the sheets' tables, with their structured references), defined names (as the sheets' names) and pivot tables (as the sheets' pivots); sheets in "sheets" are added after them, so "sheets" may be left out. At most ${importLimitsText()} per sheet are loaded. The reply lists the sheets opened and what the file held that was not kept (charts, pivot tables it cannot read alike, the parts of a cell style a cell here cannot hold, defined names it cannot read alike, formulas reading other workbooks, which keep their saved values).`,
        properties: {
          file: {
            type: "string",
            description: `A .xlsx, .xlsm, .xls (Excel 97–2003) or .ods (OpenDocument, as LibreOffice and Google Sheets save) file under artifacts/ in the workspace (at most ${MAX_XLSX_MB} MB).`,
          },
        },
        required: ["file"],
      },
      settings: {
        type: "object",
        description:
          'Optional, on a new workbook or with path: how the workbook reads what is typed, as a Google Sheets spreadsheet keeps its locale. "locale" (a tag such as "de-DE", "en-GB", "ja-JP") gives the date order and the number marks: a text typed as 1.234,5 in a de-DE workbook is the number 1234.5, and CSV files read with its marks unless csv.decimal or csv.thousands say otherwise. "dateOrder" says how an ambiguous date such as 03/04/2025 reads, over the locale\'s order: "DMY" (3 April) or "MDY" (March 4). Without either, a date reads as the viewer\'s locale writes it. Formulas always write numbers as 1234.5 with commas between arguments. With path, a field given replaces the saved one, null removes it, and one left out is kept. E.g. {"locale": "de-DE"} or {"dateOrder": "DMY"}.',
        properties: {
          locale: { oneOf: [{ type: "string" }, { type: "null" }], description: 'A locale tag, e.g. "de-DE", "fr-FR", "en-GB"; null removes it.' },
          dateOrder: {
            oneOf: [{ type: "string", enum: [...DATE_ORDERS] }, { type: "null" }],
            description: 'How 03/04/2025 reads: "DMY" (3 April) or "MDY" (March 4); null removes it.',
          },
        },
      },
      export: EXPORT_SCHEMA,
      path: {
        type: "string",
        description:
          "Instead of sheets: the saved workbook to change in place (the artifacts/spreadsheets/….json path a reply named). Give edits with it; every cell they do not name keeps its value, and the same card's file is updated.",
      },
      baseVersion: {
        type: "string",
        description:
          "Optional, with path: the version a reply named. The edits are refused, nothing written, when the file has changed since; the reply then gives its current version.",
      },
      edits: {
        type: "array",
        description:
          'With path: the changes, applied in order. A cell without a sheet name is on the first sheet. Ops: {"op": "set", "cell": "Data!B2", "v": 5, "f": "0.0%", "s": {"bold": true}} (an omitted v, f or s keeps the cell\'s own; "s": null removes the style); {"op": "setRows", "cell": "Data!B2", "rows": [[{"v": 1}, null]]} (a block from that cell; null leaves a cell as it is); {"op": "clear", "range": "Data!B2:D9"}; {"op": "fill", "from": "Data!D2", "range": "Data!D3:D1000"} (Excel\'s Fill Down / Copy and Paste: each cell of range gets the from cell, or the from block repeated from range\'s top-left, with its format and style and a formula\'s relative references moved, $ parts kept: =B2*C2 in D2 writes =B3*C3 to D3; range must hold the block a whole number of times; copying an empty cell blanks it); {"op": "pasteValues", "range": "Clean!A1:F5000"} (Excel\'s Paste Special > Values in place: each formula of range, and each cell an answer spills into, gets the value it calculates to, keeping its style and the number format it shows in, so a later deleteSheet of the sheets it read leaves no #REF!; {"op": "move", "range": "Data!A1:C9", "to": "Archive!E1"} (Excel\'s Cut and Paste: the cells, their formats and notes land with their top-left at to, replacing what was there, and the range is left empty; every formula and name reading the cells follows them, one reading the cells the paste replaced becomes #REF!, and a formula moved keeps reading the cells it read; refused when the range or where it lands cuts a merged block, array formula, table, pivot, conditional format or validation rule, or part of a spilled answer); an error stays as its code; refused over part of a spilled answer or of an array formula); {"op": "sort", "range": "Data!A2:F500", "by": [{"column": "C", "descending": true}]} (Excel\'s Data > Sort, header row left out of range: the rows of range reordered by each column of by in turn, ties kept in order, compared as SORTBY compares, blanks last; a level may instead take "order": ["High", "Medium", "Low"] (Excel\'s custom list: matching values first in that order, text without regard to case, the rest after in value order) or "fill" / "color": "#ffff00" (Sort by Cell or Font Colour: cells whose own style has it on top, at the bottom with descending, the rest kept in order; a conditional format\'s colour is not read); each row\'s cells move whole with their formats, styles and notes, a formula\'s relative references moving with its row; references from outside the range keep their addresses; refused over a hidden row, a merged block or an array formula); {"op": "appendRows", "sheet": "Data", "rows": [[...]]} (from column A, below the last row holding a value; rows landing right below a table starting in column A, without a totals row, join it, and every row a table gains, by appendRows or insertRows, gets each calculated column\'s formula where nothing is written, as in Excel); {"op": "addSheet", "name": "Q2", "rows": [[...]]}; {"op": "renameSheet", "sheet": "Old", "name": "New"} (formulas naming it are rewritten); {"op": "deleteSheet", "sheet": "Old"} (references to it become #REF!); {"op": "setSheet", "sheet": "Data", "conditionalFormats": [...], "names": [...]} (the sheet\'s conditionalFormats, filterViews, activeFilterView, slicers, notes, validations, columns, rows (row heights and hidden rows here), freeze, hidden (true or "veryHidden"; the last shown sheet cannot be hidden), protection, merges, names, tables or pivots, each written as a sheet of a new workbook writes it: a field given replaces the saved one whole, null removes it, one left out is kept; two setSheets of the same field on a sheet are refused); {"op": "insertRows", "range": "Data!5:7"} (three new rows where rows 5 to 7 were; also "deleteRows", and "insertColumns" / "deleteColumns" with columns such as "Data!B:C"): every formula on every sheet, merged cells, conditional formats and pivots follow, ranges grow or shrink, and a reference to a deleted cell becomes #REF!, as in Excel; a later edit names cells where they are after it. Housekeeping, as Google Sheets\' batchUpdate requests: {"op": "replace", "find": "Widget A", "replacement": "Widget Alpha", "range": "Data!B:B"} (Find and Replace; "range" or "sheet", neither for every sheet; matchCase, matchEntireCell, searchByRegex (REGEXREPLACE\'s patterns, $1 in the replacement) and includeFormulas, all false by default; a constant\'s new text is entered as typed; a formula is searched only with includeFormulas, and one the replace would break is left as it was and named); {"op": "duplicateSheet", "sheet": "Model", "name": "Model (High)"} (a copy right after it, its formulas naming the sheet naming the copy, as Excel copies one; refused for a sheet holding tables, pivots or slicers); {"op": "moveSheet", "sheet": "Model", "index": 0} (the tab position counting from 0; formulas unchanged); {"op": "removeDuplicates", "range": "Data!A2:F5000", "columns": ["A", "C"]} (header row left out; the first row of each group with the same values in columns, all the range\'s when left out, is kept, case and type told apart; the kept rows shift up inside the range as a sort moves them and the rest of it is cleared; cells outside it neither change nor move; refused as a sort is); {"op": "splitColumn", "range": "Data!B2:B500", "delimiter": ";"} (Text to Columns on one column, "," when delimiter is left out: each text cell\'s parts are written from it rightwards, entered as typed, over what is there; formulas and numbers are left alone); {"op": "trimWhitespace", "range": "Data!A:F"} (each text cell loses whitespace at its ends and has inner runs made one space, unless it would then read as a number, date or formula). range may be whole columns or rows for these four; {"op": "groupRows", "range": "Model!5:20"} (Excel\'s Group: each row of range one outline level deeper, up to 7, as the sheet\'s rows entries; also "groupColumns" with columns such as "Model!B:D"). Two edits writing the same cell, writing and clearing it, or writing a cell and deleting its row or column, are refused. A field an op does not read is refused, not ignored. When any edit cannot be applied, nothing is written. The reply says what changed and gives the recalculated values of the cells written, and each formula cell reading them with its value before and after the edit and the change (difference, relative change for numbers): the results that became or stopped being errors first, then the largest relative changes, counting those that stayed the same.',
        items: {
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
              description:
                "Rows of cells for setRows, appendRows and addSheet; for setSheet, the sheet's row heights and hidden rows as a sheet gives them, or null.",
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
        },
      },
      explain: {
        type: "array",
        items: { type: "string" },
        description:
          "Optional. Cells whose value the reply should explain, e.g. [\"Summary!B4\"] (a cell without a sheet name is on the first sheet; at most 5). For each one the reply gives its value and formula, the cells and ranges the formula reads with their values, what the formula's parts come to, and the cell's note. Use it to check a result before reporting it, or to find why a cell is an error.",
      },
      values: {
        type: "array",
        items: { type: "string" },
        description: `Optional. Ranges whose calculated values the reply should give, e.g. ["Dash!A1:C10", "Summary!B2:B20"] (a range without a sheet name is on the first sheet; at most ${VALUES_RANGES}), as Google Sheets' values.get: each as JSON rows, \`Dash!A1:B3 = [["E",40],["N",40],["W",70]]\`, trailing blank rows and columns left out and a blank cell inside as null. A number keeps its number when a format shows it as text; a date is its shown text; a long text is cut as other quoted texts in the reply are. A range past ${VALUES_CELLS} cells gives its first rows and its size, and a range that cannot be read (malformed, an unknown sheet, past ${MAX_RANGE_CELLS} cells) is answered with why. Use it to read what a summary, a spilled table or a dashboard shows, since the saved file holds formulas, not results.`,
      },
      dependents: {
        type: "array",
        items: { type: "string" },
        description:
          'Optional. Cells whose dependents the reply should list, e.g. ["Data!B2"] (at most 5): the formula cells that read each one, directly or through other formula cells, with their values and formulas. Use it before changing an input, to know which results it moves.',
      },
      precedents: {
        type: "array",
        items: { type: "string" },
        description:
          'Optional. Result cells to trace up to their inputs, e.g. ["Summary!B4"] (at most 5), as Excel\'s Trace Precedents: the cells holding values or blank that each one rests on through any number of formulas, on any sheet, each with its value, its note and the formula reading it, ranges listed whole, and the formula cells in between. Use it before reporting a result, to say which inputs it rests on and where they came from.',
      },
      goalSeek: {
        type: "array",
        description:
          'Optional. Goal seeks, at most 3: for each, which value of the cell "changing" (one holding a number) makes the formula cell "cell" equal "value", e.g. [{"cell": "Model!C1", "value": 100, "changing": "Inputs!B1"}]. The reply gives the value found, or says no value was found, with the closest one tried and why the search stopped. The workbook is not changed: write the value yourself if you want it. Goal seek searches numbers; to try text or TRUE/FALSE values of a cell, use "sensitivity".',
        items: {
          type: "object",
          properties: {
            cell: { type: "string", description: "The formula cell to reach the value, e.g. Model!C1." },
            value: { type: "number", description: "The value it should equal." },
            changing: { type: "string", description: "The cell to change, holding a number or blank, e.g. Inputs!B1." },
          },
          required: ["cell", "value", "changing"],
        },
      },
      sensitivity: {
        type: "array",
        description:
          'Optional. What-if data tables, at most 3, as Excel\'s Data Table: the formula cells "cells" (at most 5) calculated for each value of one input cell, or for each pair of values of two input cells (a grid), e.g. [{"cells": ["Model!C1"], "inputs": [{"cell": "Inputs!B1", "values": [0.04, 0.05, 0.06]}]}]. An input cell holds a value (a number, text or TRUE/FALSE) or is blank, not a formula, and takes at most 20 values: numbers, texts (a region name or plan code a lookup reads) or true/false. The reply lists each output\'s value for each value or pair. The workbook is not changed; to keep a table in the sheet, give the sheet "dataTables" instead.',
        items: {
          type: "object",
          properties: {
            cells: { type: "array", items: { type: "string" }, description: 'The formula cells to calculate, e.g. ["Model!C1"].' },
            inputs: {
              type: "array",
              description: "One or two input cells, each with the values it takes in turn.",
              items: {
                type: "object",
                properties: {
                  cell: { type: "string", description: "The input cell, holding a value or blank (not a formula), e.g. Inputs!B1." },
                  values: {
                    type: "array",
                    items: { oneOf: [{ type: "number" }, { type: "string" }, { type: "boolean" }] },
                    description: 'The values to try, e.g. [0.04, 0.05, 0.06] or ["East", "West"]; a text starting with = is refused.',
                  },
                },
                required: ["cell", "values"],
              },
            },
          },
          required: ["cells", "inputs"],
        },
      },
      scenarioSummary: {
        type: "array",
        description:
          'Optional. Scenario summaries, at most 3, as Excel\'s Scenario Summary: the result cells "cells" (at most 32) with the sheet\'s cells as they are, then with each scenario\'s values written in: the sheet\'s own "scenarios", or those given here by name, e.g. [{"sheet": "Model", "cells": ["Model!B5", "Model!B6"], "scenarios": {"Best case": {"B2": 0.04}, "Worst case": {"B2": 0.07}}}]. The workbook is not changed.',
        items: {
          type: "object",
          properties: {
            sheet: { type: "string", description: "The sheet whose scenarios to summarise." },
            cells: { type: "array", items: { type: "string" }, description: 'The result cells, e.g. ["Model!B5"].' },
            scenarios: {
              type: "object",
              description:
                'Optional. Scenarios to summarise instead of the sheet\'s own: each name and its changing cells on the sheet with their values (numbers, text or true/false), e.g. {"Best case": {"B2": 0.04}}.',
            },
          },
          required: ["sheet", "cells"],
        },
      },
      solve: {
        type: "array",
        description:
          'Optional. Solves, at most 3, as Excel\'s Solver: maximise, minimise or reach a value in the formula cell "objective" by changing the cells "changing" (cells or ranges holding numbers or blank, at most 50), under "constraints", e.g. [{"objective": "Model!D1", "goal": "max", "changing": ["Inputs!B1:B3"], "constraints": ["Model!E1:E5 <= Model!F1:F5", "Inputs!B1 >= 10", "Inputs!B2 int"]}]. A linear model is solved exactly (simplex, with branch and bound for int and bin); any other is searched from the cells\' current values for a local optimum. The reply gives the values found, the objective then, and whether they are optimal, a local optimum, or why none were found. The workbook is not changed: write the values yourself if you want them.',
        items: {
          type: "object",
          properties: {
            objective: { type: "string", description: "The formula cell to optimise, e.g. Model!D1." },
            goal: { type: "string", enum: ["max", "min", "value"], description: 'Maximise, minimise, or reach "value".' },
            value: { type: "number", description: 'The value to reach, for the goal "value".' },
            changing: { type: "array", items: { type: "string" }, description: 'The cells or ranges to change, e.g. ["Inputs!B1:B3"].' },
            constraints: {
              type: "array",
              items: { type: "string" },
              description:
                'Each a cell or range compared with a number, a cell or a range of the same size ("Model!E1 <= 100", "Model!E1:E5 <= Model!F1:F5", "Model!G1 = 0"), or changing cells marked whole or 0/1 ("Inputs!B2 int", "Inputs!B3:B4 bin").',
            },
            nonNegative: {
              type: "boolean",
              description: "Default true, as in Excel: a changing cell with no lower bound of its own (cell >= …, cell = …, bin) must be 0 or more.",
            },
            sensitivity: {
              type: "boolean",
              description:
                "Default false. When true and the model is linear with goal max or min and no int or bin cells, the reply adds Excel's Answer and Sensitivity report figures: each constraint row binding or its slack, its shadow price (the objective's change per unit its right side rises), and each changing cell's reduced cost.",
            },
          },
          required: ["objective", "goal", "changing"],
        },
      },
      tornado: {
        type: "array",
        description:
          'Optional. Tornado sensitivity, at most 3: what drives the formula cell "cell". Every input cell it rests on (as "precedents" finds them) holding a number is moved down and up by "change" (default 0.1, i.e. 10%) in turn, the others held, and the inputs are listed by how far each moves the result (its swing), largest first, at most 40 inputs moved. "inputs" gives an input its own low and high instead, e.g. [{"cell": "Model!B4", "inputs": [{"cell": "Inputs!B3", "low": 800, "high": 1200}]}]; inputs at 0 are named, since a relative change does not move them. The workbook is not changed.',
        items: {
          type: "object",
          properties: {
            cell: { type: "string", description: "The formula cell whose inputs to rank, e.g. Model!B4." },
            change: { type: "number", description: "How far each input is moved either way, as a share of its value: above 0, at most 1; default 0.1." },
            inputs: {
              type: "array",
              description: "Optional. Inputs moved to their own low and high instead; a cell not found among the result's inputs is moved too.",
              items: {
                type: "object",
                properties: {
                  cell: { type: "string", description: "The input cell, holding a number or blank, e.g. Inputs!B3." },
                  low: { type: "number" },
                  high: { type: "number" },
                },
                required: ["cell", "low", "high"],
              },
            },
          },
          required: ["cell"],
        },
      },
      simulate: {
        type: "array",
        description:
          'Optional. Monte Carlo simulations, at most 2: how likely the formula cells "cells" are to fall below or above a value. In every trial each cell in "inputs" takes a draw from its distribution, the workbook is recalculated on a copy, and the reply gives each result\'s mean, sample sd, "percentiles" (default [5, 50, 95]), the share of trials strictly "below" and "above" each threshold, and the inputs ranked by Spearman correlation with it. Draws equal numpy\'s legacy RandomState stream seeded with "seed", taking all "trials" draws of each input in the order given (default seed 0, trials 1000, at most 10000; fewer run on a large workbook, and the reply says how many). Trials where a result is not a number are counted and left out. E.g. [{"cells": ["Model!B5"], "inputs": [{"cell": "Inputs!B1", "distribution": "normal", "mean": 1000, "sd": 100}, {"cell": "Inputs!B2", "distribution": "triangular", "low": 8, "mode": 10, "high": 13}], "trials": 10000, "seed": 42, "below": [2000]}]. The workbook is not changed.',
        items: {
          type: "object",
          properties: {
            cells: { type: "array", items: { type: "string" }, description: 'The formula cells to summarise, at most 5, e.g. ["Model!B5"].' },
            inputs: {
              type: "array",
              description: "The input cells, at most 20, each holding a number or blank, with its distribution.",
              items: {
                type: "object",
                properties: {
                  cell: { type: "string", description: "The input cell, e.g. Inputs!B1." },
                  distribution: {
                    type: "string",
                    enum: ["normal", "uniform", "triangular", "lognormal", "discrete", "gamma", "weibull", "expon", "beta", "pert", "empirical"],
                  },
                  mean: { type: "number", description: "normal; lognormal: the mean of the underlying normal." },
                  sd: { type: "number", description: "normal: the standard deviation, 0 or more." },
                  sigma: { type: "number", description: "lognormal: the sd of the underlying normal, 0 or more." },
                  low: { type: "number", description: "uniform, triangular, pert." },
                  mode: { type: "number", description: "triangular, pert: from low to high." },
                  high: { type: "number", description: "uniform, triangular: low or more; pert: above low." },
                  values: { type: "array", items: { type: "number" }, description: "discrete: the values drawn." },
                  probabilities: { type: "array", items: { type: "number" }, description: "discrete: one per value, summing to 1." },
                  a: { type: "number", description: "gamma: the shape, 0 or more; beta: the first shape, above 0. DIST.FIT's a." },
                  b: { type: "number", description: "beta: the second shape, above 0." },
                  c: { type: "number", description: "weibull: the shape, 0 or more (DIST.FIT's weibull_min c)." },
                  scale: { type: "number", description: "gamma, weibull, expon, beta: 0 or more; default 1. Drawn as loc + scale × the standard draw." },
                  loc: { type: "number", description: "gamma, weibull, expon, beta: the shift; default 0." },
                  source: {
                    type: "string",
                    description: "empirical: a range such as Data!C2:C500; each draw is one of its numbers, equally likely (numpy's choice).",
                  },
                },
                required: ["cell", "distribution"],
              },
            },
            trials: { type: "integer", description: "How many trials, 1 to 10000; default 1000." },
            seed: { type: "integer", description: "numpy's RandomState seed, 0 to 4294967295; default 0." },
            percentiles: { type: "array", items: { type: "number" }, description: "Percentiles from 0 to 100, at most 9; default [5, 50, 95]." },
            below: { type: "array", items: { type: "number" }, description: "Thresholds, at most 5: the share of trials strictly below each." },
            above: { type: "array", items: { type: "number" }, description: "Thresholds, at most 5: the share of trials strictly above each." },
            correlations: {
              type: "array",
              description:
                "Optional. Pairs of inputs whose draws should be rank-correlated, at most 190: each input keeps exactly numpy's draws, reordered across trials by Iman-Conover so the pair's Spearman correlation nears rho; the reply gives the correlation drawn. Pairs must be consistent with each other.",
              items: {
                type: "object",
                properties: {
                  cells: { type: "array", items: { type: "string" }, description: 'Two input cells, e.g. ["Inputs!B2", "Inputs!B3"].' },
                  rho: { type: "number", description: "The Spearman correlation, from -1 to 1." },
                },
                required: ["cells", "rho"],
              },
            },
          },
          required: ["cells", "inputs"],
        },
      },
      profile: {
        oneOf: [{ type: "boolean" }, { type: "array", items: { type: "string" } }],
        description:
          'Optional. true, or a list of sheet names such as ["Sales"]: the reply then profiles the data of every sheet, or of those named, from the calculated values. For each sheet: its used range, whether row 1 reads as a header, and its data rows. For each column: its type (number, date, text, logical, or mixed with counts), distinct values, formulas, blanks and errors, the min, max and mean of its numbers, the range of its dates, and its first texts; and problems such as a header given to two columns, data rows holding the same values, typed total and subtotal rows inside the data, text with stray spaces, texts differing only in case or spaces, texts likely one value spelled several ways ("Acme Inc." and "ACME, Inc": case, accents, punctuation and word order ignored, near the fingerprint key of OpenRefine; a pair already named as differing only in case or spaces is not named again), outliers by the IQR rule, and numbers typed as text, each naming its cells. Use it to check a table built from data before reporting on it. Long profiles are cut short, saying which columns and sheets were left out.',
      },
      audit: {
        oneOf: [{ type: "boolean" }, { type: "array", items: { type: "string" } }],
        description:
          "Optional. true, or a list of sheet names: the reply then audits the formulas of every sheet, or of those named, by Excel's error-checking rules: a formula that differs from the pattern its neighbours in the row or column follow (with the formula the pattern gives there), a number typed or written into a formula where that pattern reads a cell, a formula whose range stops short of numbers next to it (=SUM(B2:B5) with B6 filled), a formula reading an empty cell, an exception in a table's calculated column, a text date with a two-digit year, and a formula cell left unlocked on a protected sheet; it also lists, to review, numbers written into every formula of a run (=B2*1.08 down a column) and calls to volatile functions (OFFSET, INDIRECT, NOW, TODAY, RAND…). Without it, the reply still names the first few cells the first three rules flag. A difference that is meant (a total row) can be left as it is.",
      },
      structure: {
        oneOf: [{ type: "boolean" }, { type: "array", items: { type: "string" } }],
        description:
          "Optional. true, or a list of sheet names: the reply then gives the structure of every sheet, or of those named, as Excel's Spreadsheet Inquire does. Each non-blank cell is an input (a value some formula reads, with its note), a calculation (a formula another formula reads), an output (a formula no formula reads: the results a reader looks at), an unused constant (a number no formula reads) or a label (text no formula reads), written as ranges. Also: for each pair of sheets, how many formulas on one read the other, and an order of the sheets from inputs to outputs when the links allow one; formula cells on a circular reference; and formulas calling INDIRECT or OFFSET, whose reads are known only when calculated. Use it first on a workbook someone else built. The workbook is not changed.",
      },
      insights: {
        oneOf: [{ type: "boolean" }, { type: "array", items: { type: "string" } }],
        description:
          "Optional. true, or a list of sheet names: the reply then tests the relationships in each sheet's table (a header row naming its columns, as profile reads it), as Excel's Analyze Data suggests them but with their statistics: the strongest Pearson correlations between number columns, with Spearman's beside them; each number column's least-squares trend per day over the first date column, with its r²; and, for each text column with a few levels, the number columns whose means differ across them (one-way ANOVA, with the group means). Each gives its p and n, and every p is adjusted by Holm's method for how many tests the sheet ran, so a pattern found by chance is not reported as significant. Constant columns, id-like text columns and pairs where one column's formulas read the other are left out and named. Use it to find what to report from data, then check a finding with CORREL.TEST or ANOVA.TEST in the sheet. The workbook is not changed.",
      },
    },
    required: ["title"],
  },
};

// One sentence per line, so guidance added by separate PRs touches separate lines.
const SYSTEM_PROMPT_SENTENCES = [
  `Use ${TOOL_NAME} whenever the user needs a spreadsheet-style table, multi-step math, or dynamic what-if analysis—do not summarize in text.`,
  `To change a workbook you already made (its reply named its saved path), call ${TOOL_NAME} with that "path" and "edits" naming only the cells and sheets that change, never the whole workbook again: resending it costs the whole workbook and risks changing cells by accident.`,
  `To add or remove rows or columns in the middle of a saved workbook, use the edits ops insertRows / deleteRows / insertColumns / deleteColumns with a range such as "Data!5:7" or "B:C" rather than rewriting the cells below: every formula, merged cell, conditional format and pivot that reads them moves with them, and references to deleted cells become #REF! as in Excel.`,
  `Build LIVE sheets where every cell is an object {"v": value, "f": format}.`,
  `For formulas, set "v" to a string starting with "=" (e.g., {"v": "=B2*1.05", "f": "$#,##0.00"}).`,
  `For dates, use date strings like "01/15/2025" or date formulas like "=TODAY()" or "=DATE(2025,1,15)".`,
  `The spreadsheet auto-parses common date formats (MM/DD/YYYY, YYYY-MM-DD, DD-MMM-YYYY) into date serial numbers for calculations.`,
  `Date arithmetic works: "=B2-TODAY()" calculates days between dates.`,
  `Inside a formula, write a date as DATE(2025,1,15) or a cell reference, not in quotes: as in Excel, "01/15/2025" written in a formula is text, so comparing it with a date cell is FALSE.`,
  `When the user's dates or numbers follow a locale (DD/MM dates, 1.234,56), give "settings": {"locale": "de-DE"} or {"dateOrder": "DMY"} on the call (or with "path") rather than rewriting the values; formulas still write 1234.5 with commas between arguments.`,
  `A workbook with settings.dateOrder "MDY" (or an en-US locale) reads date text in formulas month first as US Excel does (DATEVALUE("03/04/2025") is March 4); without settings, write dates in formulas as DATE(y,m,d) or ISO text ("2025-03-04") rather than slash text.`,
  `Never pre-calculate; let the spreadsheet compute using cell refs, functions (SUM, AVERAGE, IF, TODAY, DATE, DATEDIF, etc.), and arithmetic.`,
  `Standard formats: "$#,##0.00" currency, "#,##0" integer, "0.00%" percent, "0.00" decimal, "MM/DD/YYYY" date, "DD-MMM-YYYY" date, "YYYY-MM-DD" ISO date.`,
  `Format is optional for plain text/numbers.`,
  `To work on data that arrives as a CSV or TSV file (an export, a log, an API dump), load it into a sheet with "csv": {"file": "artifacts/…/x.csv"} instead of writing its rows as cells, then build formulas on other sheets that read it.`,
  `When the user gives an Excel or OpenDocument file (.xlsx, .xlsm, .xls or .ods), open it with "xlsx": {"file": "artifacts/…/book.xlsx"} rather than copying its cells, then add analysis sheets in "sheets"; an .xls that is password-protected, saved by Excel 95 or earlier, or a web page or XML file under an .xls name is refused, and the reply lists what the file held that is not kept.`,
  `An opened .xlsx keeps the column widths and row heights set by hand, hidden rows and columns and frozen panes as the sheets' "columns", "rows" and "freeze"; keep them when writing a sheet back.`,
  `Opening an .xlsx reads a sheet's AutoFilter back as its active filter view "AutoFilter", and an Excel table's own filter, when it is its sheet's one filter, as a view named after the table, value lists and custom conditions alike; top 10, colour, icon, dynamic and date filters, a custom condition it cannot read, and a filter whose range does not start at row 1 or stops above rows it would hide are not read, their rows staying hidden as the file has them.`,
  `Opening an .xlsx reads an Excel table's slicers as slicers of its table's sheet ("slicers"), one per column, when the table's header is on row 1; a second slicer on a column and pivot-table slicers are not read, and the reply names them.`,
  `Style the cells people read with "s": bold headers and totals, a fill for the input cells someone may change, borders, alignment, e.g. {"v": "Total", "s": {"bold": true, "border": {"top": "thin"}}}; a format colour shows negatives in red: "#,##0;[Red]-#,##0".`,
  `Say where an input or assumption comes from in the sheet's "notes", e.g. {"cell": "B3", "text": "Growth rate from the 2024 annual report"}: the note travels with the file into Excel, and asking to explain the cell reads back a note the user wrote.`,
  `Let the sheet point at what matters with "conditionalFormats" rather than fixed fills: a colour scale on a column of rates, data bars on amounts, a rule that highlights what breaks a limit, e.g. {"range": "D2:D20", "type": "formula", "formula": "=$D2>$C2", "style": {"fill": "#FFC7CE", "color": "#9C0006"}}.`,
  `Mark the inputs a person may change with "validations", so a what-if model gets the values its formulas expect: a scenario from a list, an option as a checkbox, a rate in a range, e.g. {"range": "B2", "type": "list", "values": ["Low", "Base", "High"]}, {"range": "B3", "type": "checkbox"}, {"range": "B4", "type": "decimal", "operator": "between", "value": 0, "value2": 1, "message": "A rate from 0 to 1"}; the reply names cells whose value breaks their rule.`,
  `When the person is meant to change only some inputs of a model, protect the sheet with "protection": {"unlocked": ["B1:B3"]} so the formulas cannot be typed over in the View.`,
  `To compare a model under named scenarios, as Excel's Scenario Manager > Summary, ask for "scenarioSummary": [{"sheet": "Model", "cells": ["Model!B5"], "scenarios": {"Best case": {"B2": 0.04}}}], giving the scenarios by name or keeping them in the sheet's "scenarios"; the workbook is not changed.`,
  `Lay a sheet out for reading with "columns" (widths, hidden helper columns), "rows" (heights, hidden rows) and "freeze" (the header rows and label columns that stay in view), e.g. "columns": [{"column": "A", "width": 180}, {"column": "F", "hidden": true}], "freeze": {"rows": 1, "columns": 1}.`,
  `A filter view's filter can hold a condition instead of, or beside, a value list, as Excel's custom filter: {"column": "D", "condition": {"operator": ">", "value": "20", "and": {"operator": "<=", "value": "50"}}} ("and" or "or", with = <> < <= > >=); a number value compares as a number, any other as text ignoring case, and * and ? are wildcards with = and <>.`,
  `In the View, a column's filter menu edits its condition as well as its values, and ticking values keeps the condition: a row shows when its text is ticked or its value meets the condition.`,
  `While a sheet's filter has a criterion, a row hidden by hand inside its range counts as filtered, as in Excel, so SUBTOTAL leaves it out with every function number (1–11 too) and AGGREGATE with its hidden-row options.`,
  `When an analysis needs a method no built-in function has, define it once in the sheet's "functions" and call it from formulas, rather than pasting a computed number: it then recalculates when the data changes.`,
  `Give the inputs and ranges a model reads more than once a defined name in "names" (TaxRate, Sales), and a calculation written in more than one formula a named LAMBDA, so a formula says what it computes and an input is changed in one place.`,
  `Make a block of records with a header row a table in "tables" and write its formulas with structured references (Sales[Amount], [@Price]), so a formula says which column it reads and keeps reading all of it when the table's range is widened for new rows.`,
  `Tables go both ways with Excel: Download to Excel writes each sheet's "tables" as Excel tables, and opening an .xlsx keeps its Excel tables as the sheets' "tables", with formulas keeping their structured references (Sales[Amount], [@Amount]) and recalculating, so rows added in Excel are read; a table the workbook cannot hold (one without a header row, say) stays plain cells, formulas reading it keep their saved values, and the reply names it.`,
  `Google Sheets functions work too, so a formula written from Sheets habit calculates: text and array functions (SPLIT, JOIN, REGEXMATCH, FLATTEN, SORTN, ARRAY_CONSTRAIN, ARRAYFORMULA, QUERY), counting and statistics functions (COUNTUNIQUE, COUNTUNIQUEIFS, ISBETWEEN, AVERAGE.WEIGHTED, MARGINOFERROR), validation functions (ISDATE, ISEMAIL, ISURL), conversion functions (EPOCHTODATE, TO_DATE, TO_PERCENT, TO_DOLLARS, TO_PURE_NUMBER, TO_TEXT), operator functions (ADD, MINUS, MULTIPLY, DIVIDE, EQ, NE, GT, GTE, LT, LTE, UMINUS, UPLUS, UNARY_PERCENT) and complex-number functions (IMLOG, IMTANH, IMCOTH).`,
  `pandas-style analysis takes one formula too: summary functions (DESCRIBE, VALUECOUNTS, CORRMATRIX, COVMATRIX, GROUPBY, PIVOTBY), series functions (CUMSUM, CUMPROD, CUMMAX, CUMMIN, FILLNA, INTERPOLATE, DIFF, PCTCHANGE, ROLLING, RESAMPLE, ROLLING2, EXPANDING, SHIFT, RANKS, EMA, ZSCORE, OUTLIERS, AUTOCORREL, PACF, CCF, ADFULLER, DECOMPOSE, CUMCOUNT) over a row or column, interpolation functions (INTERP, SPLINE) for y at a new x from known x and y, binning and encoding functions (CUT, QCUT, DUMMIES), table-cleaning functions (DROPNA, DUPLICATED, DROPDUPLICATES, EXPLODE) and fuzzy-matching functions (FUZZYSCORE, FUZZYLOOKUP), e.g. =DESCRIBE(A1:C100, TRUE), =VALUECOUNTS(B2:B100), =FILLNA(B2:B100, "ffill"), =ROLLING(B2:B100, 7, AVERAGE), =ROLLING(B2:B100, "7D", AVERAGE, , A2:A100) for a 7-day window over irregular dates in A, =RESAMPLE(A2:A100, B2:B100, "MS", SUM) for monthly totals that keep the empty months (also "W", "W-MON", "QS", "YE-MAR", "7D"), =CUT(B2:B100, {0,18,65,120}), =DUMMIES(B1:B100, TRUE, TRUE) for a 0/1 column per category but the first (left out so a regression with a constant can take them), =INTERP(D2:D10, A2:A100, B2:B100), =SPLINE(D2:D10, A2:A100, B2:B100, "natural"), =DROPNA(A1:C100, {2,3}, "any", TRUE), =FILTER(A2:C100, DUPLICATED(A2:C100)) to show the rows that repeat, =EXPLODE(A1:C100, 3, ";", TRUE) to give a row per item of a list like "a;b;c", =FUZZYLOOKUP(B2:B100, C2:C100) to match each name in B to its nearest spelling in C ("Jon Smith" to "John Smith").`,
  `CUMSUM, DIFF, PCTCHANGE, SHIFT and RANKS take a last by argument of group keys to run within each group, and CUMCOUNT numbers each group's rows from 0, e.g. =CUMSUM(C2:C100, A2:A100) for a running total per region.`,
  `Running and expanding statistics follow pandas too: =EXPANDING(B2:B100, AVERAGE) for a year-to-date mean, =B2:B100/CUMMAX(B2:B100)-1 for the drawdown from the peak so far, =ROLLING2(B2:B100, C2:C100, 20, CORREL) for a rolling correlation of two series.`,
  `GROUPBY and PIVOTBY take several aggregations at once as a row (or column) of functions, one column (or row) per function under its name, e.g. =GROUPBY(A2:A100, C2:C100, HSTACK(SUM, AVERAGE, COUNT)) for the total, mean and count of each group.`,
  `Survey weights and pre-aggregated counts take the weighted functions (AVERAGE.WEIGHTED, MEDIAN.WEIGHTED, PERCENTILE.WEIGHTED, STDEV.WEIGHTED), the weights in a range beside the values, e.g. =PERCENTILE.WEIGHTED(B2:B100, C2:C100, 0.9).`,
  `Sampled data takes numerical functions as numpy computes them: calculus functions (TRAPEZOID, GRADIENT), e.g. =TRAPEZOID(B2:B100, A2:A100) for the area under a curve over unevenly spaced x, =GRADIENT(B2:B100, A2:A100) for the rate of change at each point.`,
  `Cycles in a series take Fourier functions (FFT, IFFT, PERIODOGRAM) as numpy.fft and scipy.signal.periodogram compute them, at any length: =FFT(B2:B100) spills each bin as complex text that IMREAL, IMAGINARY and IMABS read (split TRUE, its third argument, gives real and imaginary columns instead), IFFT is its inverse divided by the length, and =PERIODOGRAM(B2:B100, 24) spills a row per frequency from 0 to the Nyquist frequency with its power beside it (fs 24 gives cycles per day for hourly samples), the period being 1 over the frequency of the largest power past frequency 0; the range holds only the series, as a blank cell answers #VALUE!.`,
  `Matrices take linear algebra functions (MSOLVE, MEIGEN, MSVD, MCHOLESKY, MRANK, MTRACE, MNORM) as numpy.linalg computes them: solve a system with =MSOLVE(B3:C4, A3:A4), the x with B3:C4·x = A3:A4, rather than MMULT(MINVERSE(…)); MEIGEN (of a symmetric matrix) spills the eigenvalues in the first row with each eigenvector in the column below its value, and MSVD the singular values in the first row with the matching column of U and then of V below each, or one part with "values", "vectors", "U" or "V".`,
  `Timestamps from logs and APIs take timestamp functions (ISO.TODATE, TZ.CONVERT): =ISO.TODATE(A2) reads ISO 8601 text such as "2024-03-10T12:00:00Z" as the instant in UTC, and =TZ.CONVERT(ISO.TODATE(A2), "UTC", "America/New_York") moves it to a time zone with daylight saving, so grouping events by the user's local day or hour is right all year.`,
  `Whether a finding could be chance takes one formula as well: significance functions (CORREL.TEST, OLS, OLS.RESID, VIF, LOGIT, LOGIT.PREDICT, TTEST.1SAMP, KRUSKAL.TEST, LEVENE.TEST, BARTLETT.TEST, FISHER.TEST, TUKEY.HSD, CHISQ.CONTINGENCY, CRAMERS.V, PROPORTIONS.ZTEST, MCNEMAR.TEST, PADJUST), e.g. =CORREL.TEST(B2:B100, C2:C100, "spearman"), =LEVENE.TEST(A2:A100, B2:B100, C2:C100), =TUKEY.HSD(A2:A100, B2:B100, C2:C100) for which groups differ, =CHISQ.CONTINGENCY(B3:C6) for whether two categories in a table of counts are related (its p value on the second row), =PROPORTIONS.ZTEST({120,150}, {1000,1000}) for an A/B test of two conversion rates, =OLS(A1:A100, B1:C100, TRUE, TRUE) for each coefficient's t, p and interval, =OLS(A1:A100, DUMMIES(B1:B100, TRUE, TRUE), TRUE, TRUE) to regress on a category, =LOGIT(--(B2:B100>25), C2:C100) for a yes/no outcome (a 0/1 column such as churned, or a condition made one with --), =LOGIT.PREDICT(--(B2:B100>25), C2:C100, {10;40}) for its probability at new x.`,
  `How large a difference is, next to its p value: effect-size and bootstrap functions (COHEN.D, HEDGES.G, BOOTSTRAP.CI, the last an interval for any statistic, reproducible from its seed), e.g. =COHEN.D(B2:B100, C2:C100), =BOOTSTRAP.CI(B2:B100, MEDIAN, 0.95, 2000, 1) for the lower and upper limits.`,
  `When a sheet runs one test per column or segment, adjust the p-values for the number of tests with PADJUST(p_values, [method]) ("holm" by default, "bonferroni", or "bh" for the false discovery rate), e.g. =PADJUST({0.01;0.04;0.03}, "bh") <= 0.05 over the p-values, rather than comparing each raw p-value with 0.05.`,
];

export const SYSTEM_PROMPT = SYSTEM_PROMPT_SENTENCES.join(" ");
