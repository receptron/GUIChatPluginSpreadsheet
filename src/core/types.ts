/**
 * Spreadsheet Plugin Types
 *
 * Plugin-specific types only.
 * Common types are imported from gui-chat-protocol.
 */

/** Mirrors the engine's `StoredCellValue`. */
import type { CustomFunctionSpec } from "agentcalc/internal/customFunctionSpecs";
import type { DefinedNameSpec, TableSpec } from "agentcalc/internal/types";
import type { CsvDecimalMark, CsvGroupSeparator } from "./csvNumbers";
import type { SheetObjectField } from "./sheetObjectFields";

/** A value written into a cell: a number, a text or a logical; a text starting with `=` is a formula. */
export type SpreadsheetCellValue = string | number | boolean;

/** A cell as a new workbook gives it: its value or formula, and an optional format code and style. */
export interface SpreadsheetCell {
  /** The value; a text starting with `=` is a formula. */
  v: SpreadsheetCellValue;
  /** An Excel number format code, e.g. `"$#,##0.00"`, `"0.00%"` or `"#,##0"`. */
  f?: string;
  /** Style as written: bold, colours, alignment, border (`readCellStyle` reads it; an unreadable part is ignored). */
  s?: unknown;
}

/** A cell as a stored workbook actually holds it. The engine's `normalizeData`
 *  folds all four forms, and models and hand edits write all four, so a
 *  workbook read back off disk cannot promise `{ v }` for every cell. The tool
 *  SCHEMA is deliberately stricter — it says what a caller should emit, not
 *  what an existing file may contain. */
export type StorableCell =
  | SpreadsheetCell
  | {
      /** No value: a blank cell that still carries a format or a style. */
      v?: null;
      /** An Excel number format code. */
      f?: string;
      /** The cell's style, as {@link SpreadsheetCell.s}. */
      s?: unknown;
    }
  | SpreadsheetCellValue
  | null;

/** A sheet of a workbook: its name, its cells, and the objects it holds. */
export interface SpreadsheetSheet {
  /** The sheet's name, as formulas and the tab bar show it. */
  name: string;
  /** The cells, row by row from A1. */
  data: StorableCell[][];
  /** Functions this workbook defines, usable from any of its sheets (#114). */
  functions?: CustomFunctionSpec[];
  /** Highlight rules, colour scales and data bars, in priority order (conditionalFormat.ts). */
  conditionalFormats?: unknown;
  /** Saved filter views, the one the sheet opens with, and slicers (filterViews.ts). */
  filterViews?: unknown;
  /** The filter view the sheet opens with. */
  activeFilterView?: unknown;
  /** Slicers: a row of buttons above the sheet, one per value of a column, that filter the sheet by that column. */
  slicers?: unknown;
  /** Excel tables on this sheet, which formulas on any sheet name by structure: =SUM(Sales[Amount]) (#1090). */
  tables?: TableSpec[];
  /** Notes on cells, `{ cell, text, author? }` as written (cellNotes.ts reads them; an unreadable one is left out). */
  notes?: unknown;
  /** Data validation rules: lists, checkboxes and input rules, in the order written (dataValidation.ts). */
  validations?: unknown;
  /** Column widths and hidden columns, row heights and hidden rows, and frozen panes (sheetLayout.ts). */
  columns?: unknown;
  /** Row heights and hidden rows. */
  rows?: unknown;
  /** Frozen panes: the rows and columns that stay in view. */
  freeze?: unknown;
  /** `true` when Excel's Hide hides the sheet, `"veryHidden"` when only VBA shows it again (sheetVisibility.ts). */
  hidden?: unknown;
  /** Names this sheet defines: workbook names any sheet's formulas use, and with `scope: "sheet"` its own (#1080). */
  names?: DefinedNameSpec[];
  /** `true`, or the ranges left unlocked on a protected sheet (sheetProtection.ts). */
  protection?: unknown;
  /** Merged blocks, each an A1 range such as `A1:D1`: the block shows its top-left cell, and its other cells are blank (mergedCells.ts). */
  merges?: string[];
  /** Pivot tables drawn on the sheet, each recalculated from its source (pivotTables.ts). */
  pivots?: unknown;
  /** The workbook's iterative calculation, as Excel's option: `{ enabled, maxIterations?, maxChange? }`; the first sheet holding one sets it (iterationSettings.ts). */
  iterativeCalculation?: unknown;
  /** Array formulas entered with Ctrl+Shift+Enter, each an A1 range such as `C2:C5`: the formula is in its top-left cell,
   *  its other cells are blank, and the answer fills it as Excel fits it (arrayFormulaFit.ts). */
  arrayFormulas?: string[];
  /** What-if data tables drawn into the sheet's cells, as Excel's Data Table dialog makes them (dataTables.ts). */
  dataTables?: unknown;
  /** Named sets of values for cells on the sheet, as Excel's Scenario Manager keeps them (scenarios.ts). */
  scenarios?: unknown;
  /** The workbook's reading settings, `{ locale, dateOrder }`, kept on its first sheet (workbookSettings.ts). */
  settings?: unknown;
}

/** `sheets` is the workbook itself, or — when the host gave the plugin
 *  `files.artifacts` — the workspace-relative path it was saved to. */
export interface SpreadsheetToolData {
  /** The workbook's sheets, or the path it was saved to. */
  sheets: SpreadsheetSheet[] | string;
}

/** Where a sheet's cells come from when a tool call loads them from CSV or TSV instead of giving `data`:
 *  a file under `artifacts/` in the workspace, or the text itself. */
export interface CsvSource {
  /** A .csv, .tsv or .txt file under `artifacts/` in the workspace, e.g. `artifacts/data/sales.csv`. Give `file` or `text`, not both. */
  file?: string;
  /** The CSV text itself, for data already held. */
  text?: string;
  /** `,` `\t` `;` or `|`; detected from the first record when not given. */
  delimiter?: string;
  /** For `file` only: the file's encoding, e.g. `"utf-8"`, `"shift_jis"` or `"cp932"`; detected when not given. The reading options are named as pandas `read_csv` names them. */
  encoding?: string;
  /** The decimal mark of numbers in the file: `"."` or `","`. Left out, it is the workbook locale's unless that clashes with `thousands`, else `"."`. */
  decimal?: CsvDecimalMark;
  /** The separator between groups of three digits, other than `decimal`. Left out, it is the workbook locale's unless that clashes with `decimal`, else none. */
  thousands?: CsvGroupSeparator | null;
  /** Fields that mark a missing value, e.g. `["N/A", "-"]`; such a field below the header becomes an empty cell. */
  naValues?: string[];
  /** How many rows at the top of the file to leave out. */
  skipRows?: number;
  /** The row holding the column names, counted from 1 after `skipRows` and comment lines; rows above it are left out. */
  header?: number | null;
  /** A character that starts a comment, e.g. `"#"`: a line starting with it is left out, and one that starts or interrupts an unquoted field ends the line. */
  comment?: string | null;
  /** How many rows at the end of the file to leave out, after its trailing empty lines; the header row is kept. */
  skipFooter?: number;
}

/** A sheet a tool call fills from CSV; its `data` is built from the rows before anything reads it. */
export interface CsvSheet {
  /** The sheet's name. */
  name: string;
  /** Where its cells come from. */
  csv: CsvSource;
  /** Functions this workbook defines, usable from any of its sheets. */
  functions?: CustomFunctionSpec[];
  /** As on a sheet given with `data`: the workbook's iterative calculation. */
  iterativeCalculation?: unknown;
  /** Excel tables on this sheet, which formulas on any sheet name by structure: =SUM(Sales[Amount]) (#1090). */
  tables?: TableSpec[];
}

/** A sheet whose cells a tool call loads from JSON or JSON Lines, flattened as pandas `json_normalize` does. */
export interface JsonSheet extends Omit<CsvSheet, "csv"> {
  /** Where its records come from, and how they are flattened. */
  json: {
    /** A .json, .jsonl or .ndjson file under `artifacts/` in the workspace, read as UTF-8. Give `file` or `text`, not both. */
    file?: string;
    /** The JSON text itself. */
    text?: string;
    /** JSON Lines: one record per line. True by default for a .jsonl or .ndjson file; otherwise the JSON is a list of records, or one object. */
    lines?: boolean;
    /** What joins a nested key to its parent's: `"."` by default. */
    sep?: string;
    /** How many levels of nested objects are flattened (0: none); deeper objects are kept as their JSON text. All levels by default. */
    maxLevel?: number;
  };
}

/** A workbook a tool call opens: an .xlsx, .xlsm, .xls or .ods file under `artifacts/` in the workspace. */
export interface XlsxSource {
  /** The workbook's path under `artifacts/` in the workspace. */
  file: string;
}

/** The arguments of a call that makes a new workbook, and the analyses its reply carries. */
export interface SpreadsheetArgs {
  /** The spreadsheet's title. */
  title: string;
  /**
   * The sheets, each giving its cells in `data` or loading them from `csv`, `json` or `parquet`.
   * Optional when `xlsx` opens a workbook; then these are added after its sheets.
   */
  sheets?: (
    | SpreadsheetSheet
    | CsvSheet
    | JsonSheet
    | (Omit<CsvSheet, "csv"> & {
        /** Where its cells come from. */
        parquet: {
          /** A .parquet file under `artifacts/` in the workspace. */
          file: string;
        };
      })
  )[];
  /** A workbook to open instead of retyping its cells; every worksheet becomes a sheet. */
  xlsx?: XlsxSource;
  /** Cells whose value the reply explains: `Summary!B4`, or `B4` on the first sheet. */
  explain?: string[];
  /** Ranges whose calculated values the reply gives as rows: `Dash!A1:C10`, or `A1:C10` on the first sheet. */
  values?: string[];
  /** Cells whose dependents the reply lists: the formula cells that read them, directly or through others. */
  dependents?: string[];
  /** Cells whose precedents the reply lists: the input cells they rest on, through any number of formulas. */
  precedents?: string[];
  /** Tornadoes: every number input of `cell` moved down and up in turn, ranked by how far it moves the result. */
  tornado?: {
    /** The formula cell whose inputs to rank, e.g. `Model!B4`. */
    cell: string;
    /** How far each input is moved either way, as a share of its value: above 0, at most 1; default 0.1. */
    change?: number;
    /** Inputs moved to their own low and high instead. */
    inputs?: {
      /** The input cell, holding a number or blank. */
      cell: string;
      /** The input's low value. */
      low: number;
      /** The input's high value. */
      high: number;
    }[];
  }[];
  /** Monte Carlo simulations: each input drawn from its distribution in every trial, the result cells summarised. */
  simulate?: {
    /** The formula cells to summarise, e.g. `["Model!B5"]`. */
    cells: string[];
    /** The input cells, each holding a number or blank, with its distribution and that distribution's parameters. */
    inputs: ({
      /** The input cell, e.g. `Inputs!B1`. */
      cell: string;
      /** The distribution each trial draws it from. */
      distribution: SimulationDistributionName;
    } & Record<string, unknown>)[];
    /** How many trials, 1 to 10000; default 1000. Fewer run on a large workbook, and the reply says how many. */
    trials?: number;
    /** numpy's RandomState seed; default 0. */
    seed?: number;
    /** Percentiles from 0 to 100 to report; default `[5, 50, 95]`. */
    percentiles?: number[];
    /** Thresholds: the share of the trials answering a number that are strictly below each. */
    below?: number[];
    /** Thresholds: the share of the trials answering a number that are strictly above each. */
    above?: number[];
    /** Pairs of inputs drawn with a rank correlation. */
    correlations?: {
      /** Two input cells, e.g. `["Inputs!B2", "Inputs!B3"]`. */
      cells: string[];
      /** The Spearman correlation to draw them with, from -1 to 1; the reply gives the correlation drawn. */
      rho: number;
    }[];
  }[];
  /** Goal seeks: which value of `changing` makes the formula cell `cell` equal `value`. */
  goalSeek?: {
    /** The formula cell to reach the value, e.g. `Model!C1`. */
    cell: string;
    /** The value it should equal. */
    value: number;
    /** The cell to change, holding a number or blank, e.g. `Inputs!B1`. */
    changing: string;
  }[];
  /** Data tables: the output cells' values for each value of one input cell, or each pair of values of two. */
  sensitivity?: {
    /** The formula cells to calculate, e.g. `["Model!C1"]`. */
    cells: string[];
    /** One or two input cells, each with the values it takes in turn. */
    inputs: {
      /** The input cell, holding a value or blank (not a formula), e.g. `Inputs!B1`. */
      cell: string;
      /** The values to try, e.g. `[0.04, 0.05, 0.06]`. */
      values: SpreadsheetCellValue[];
    }[];
  }[];
  /** Scenario summaries: the result cells' values with each scenario written in, the sheet's own `scenarios` or those given by name. */
  scenarioSummary?: {
    /** The sheet whose scenarios to summarise. */
    sheet: string;
    /** The result cells, e.g. `["Model!B5"]`. */
    cells: string[];
    /** Scenarios given by name, each a value for each of its cells, in place of the sheet's own. */
    scenarios?: Record<string, Record<string, SpreadsheetCellValue>>;
  }[];
  /** Solves: maximise, minimise or reach a value in `objective` by changing cells, under constraints such as "Model!E1 <= 100". */
  solve?: {
    /** The formula cell to optimise, e.g. `Model!D1`. */
    objective: string;
    /** Maximise, minimise, or reach `value`. */
    goal: "max" | "min" | "value";
    /** The value to reach, for the goal `"value"`. */
    value?: number;
    /** The cells or ranges to change, e.g. `["Inputs!B1:B3"]`. */
    changing: string[];
    /** Constraints such as `"Model!E1 <= 100"`. */
    constraints?: string[];
    /** Default true, as in Excel: a changing cell with no lower bound of its own must be 0 or more. */
    nonNegative?: boolean;
    /** Add each constraint's slack and shadow price and each changing cell's reduced cost (a linear max or min model). */
    sensitivity?: boolean;
  }[];
  /** Sheets whose data the reply profiles: `true` for every sheet, or their names. */
  profile?: boolean | string[];
  /** Sheets the reply audits by Excel's error-checking rules: `true` for every sheet, or their names. */
  audit?: boolean | string[];
  /** Sheets whose structure the reply gives (inputs, calculations, outputs, links between sheets): `true` for every sheet, or their names. */
  structure?: boolean | string[];
  /** Sheets whose table's relationships the reply tests (correlations, trends, group differences): `true` for every sheet, or their names. */
  insights?: boolean | string[];
  /** The workbook's locale and date order (workbookSettings.ts); a field null removes it. */
  settings?: {
    /** A locale tag, e.g. `"de-DE"`, giving the date order and the number marks; null removes it. */
    locale?: string | null;
    /** How 03/04/2025 reads: `"DMY"` (3 April) or `"MDY"` (March 4); null removes it. */
    dateOrder?: string | null;
  };
  /** Files to write once the workbook is made or edited: an .xlsx of the whole workbook, or a .csv of one sheet. */
  export?: {
    /** The file to write under `artifacts/` in the workspace; its extension says what it holds. */
    file: string;
    /** For a .csv or JSON file: the sheet to write; may be left out when the workbook has one sheet. */
    sheet?: string;
  }[];
}

/** The distributions a simulation input may be drawn from. */
export type SimulationDistributionName =
  "normal" | "uniform" | "triangular" | "lognormal" | "discrete" | "gamma" | "weibull" | "expon" | "beta" | "pert" | "empirical";

/** One cell an edit writes: a cell object, a bare value, or null to leave the cell as it is. */
export type SpreadsheetEditCell =
  | {
      /** The value or formula; an omitted one keeps the cell's own. An object gives at least one of `v`, `f` and `s`. */
      v?: SpreadsheetCellValue;
      /** The number format code; an omitted one keeps the cell's own. */
      f?: string;
      /** The style; an omitted one keeps the cell's own, and null removes it. */
      s?: unknown;
    }
  | SpreadsheetCellValue
  | null;

/** One change to a saved workbook. A cell without a sheet name is on the first sheet. */
export type SpreadsheetEdit =
  /** Writes one cell, given at least one of `v`, `f` and `s`; an omitted one keeps the cell's own, and `"s": null` removes the style. */
  | {
      /** The edit's kind. */
      op: "set";
      /** The cell, e.g. `Data!B2`. */
      cell: string;
      /** The value or formula to write. */
      v?: SpreadsheetCellValue;
      /** The number format code to write. */
      f?: string;
      /** The style to write, as a cell's `s`; null removes it. */
      s?: unknown;
    }
  /** Writes a block whose top-left is `cell`; a null entry leaves its cell as it is. */
  | {
      /** The edit's kind. */
      op: "setRows";
      /** The block's top-left cell. */
      cell: string;
      /** The block's rows of cells. */
      rows: SpreadsheetEditCell[][];
    }
  /** Blanks the range's cells: value, format and style. */
  | {
      /** The edit's kind. */
      op: "clear";
      /** The cells to blank, e.g. `Data!A2:C9`. */
      range: string;
    }
  /** Excel's Fill Down / Copy and Paste: each cell of `range` gets the `from` cell, or the `from` block repeated, a formula's relative references moved. */
  | {
      /** The edit's kind. */
      op: "fill";
      /** The cell or block to copy. */
      from: string;
      /** The cells to fill, a whole number of `from` blocks. */
      range: string;
    }
  /** Each formula of `range`, and each cell an answer spills into, replaced by the value it calculates to (Paste Special > Values). */
  | {
      /** The edit's kind. */
      op: "pasteValues";
      /** The cells to replace by their values. */
      range: string;
    }
  /** The cells of `range` cut and pasted with their top-left at the cell `to`, references to them following (Cut and Paste). */
  | {
      /** The edit's kind. */
      op: "move";
      /** The cells to move. */
      range: string;
      /** Where the block's top-left lands: one cell, or a range the block's size. */
      to: string;
    }
  /** Rows of `range` reordered by each level of `by` in turn; a column letter of the range, ascending unless `descending`. */
  | {
      /** The edit's kind. */
      op: "sort";
      /** The rows to sort, the header row left out. */
      range: string;
      /** The sort levels, in order. */
      by: {
        /** A column letter of `range`. */
        column: string;
        /** Reverse this level's order. */
        descending?: boolean;
      }[];
    }
  /** Writes rows from column A, below the last row holding a value. */
  | {
      /** The edit's kind. */
      op: "appendRows";
      /** The sheet to append to. */
      sheet: string;
      /** The rows to write. */
      rows: SpreadsheetEditCell[][];
    }
  /** Adds a sheet at the end. */
  | {
      /** The edit's kind. */
      op: "addSheet";
      /** The new sheet's name. */
      name: string;
      /** Its rows from A1. */
      rows?: SpreadsheetEditCell[][];
    }
  /** Renames a sheet and rewrites the references to it in formulas (not text that names it, such as `INDIRECT`'s). */
  | {
      /** The edit's kind. */
      op: "renameSheet";
      /** The sheet to rename. */
      sheet: string;
      /** Its new name. */
      name: string;
    }
  /** Deletes a sheet: a reference to it becomes `#REF!`, and a 3-D reference spanning it loses it. */
  | {
      /** The edit's kind. */
      op: "deleteSheet";
      /** The sheet to delete. */
      sheet: string;
    }
  /** The sheet's objects, each as a sheet of a new workbook gives it: a field given replaces the saved one, null removes it. */
  | ({
      /** The edit's kind. */
      op: "setSheet";
      /** The sheet to change. */
      sheet: string;
    } & Partial<Record<SheetObjectField, unknown>>)
  /** Rows or columns as Excel selects them: `Data!5:7`, `B:C`, `Data!4`; every formula on every sheet follows. */
  | {
      /** The edit's kind. */
      op: "insertRows" | "deleteRows" | "insertColumns" | "deleteColumns";
      /** The rows or columns. */
      range: string;
    }
  /** Excel's Group: each row (`Model!5:20`) or column (`Model!B:D`) of range one outline level deeper. */
  | {
      /** The edit's kind. */
      op: "groupRows" | "groupColumns";
      /** The rows or columns to group. */
      range: string;
    }
  /** Find and replace in `range`, on `sheet`, or on every sheet (Google Sheets' FindReplaceRequest). */
  | {
      /** The edit's kind. */
      op: "replace";
      /** The text, or with `searchByRegex` the pattern, to find. */
      find: string;
      /** What replaces each match. A change that would turn a constant into a formula, a formula into a constant, or a readable formula into one Excel cannot read is not made. */
      replacement: string;
      /** Where to search; every sheet when neither `range` nor `sheet` is given. */
      range?: string;
      /** The sheet to search, in place of `range`. */
      sheet?: string;
      /** Match case; any case by default. */
      matchCase?: boolean;
      /** Match the whole cell; anywhere in the cell by default. */
      matchEntireCell?: boolean;
      /** Read `find` as a regular expression. */
      searchByRegex?: boolean;
      /** Search formulas' text too. */
      includeFormulas?: boolean;
    }
  /** A copy of `sheet` named `name`, right after it, its formulas naming the sheet naming the copy. */
  | {
      /** The edit's kind. */
      op: "duplicateSheet";
      /** The sheet to copy. */
      sheet: string;
      /** The copy's name. */
      name: string;
    }
  /** `sheet` moved to tab position `index`, counting from 0. */
  | {
      /** The edit's kind. */
      op: "moveSheet";
      /** The sheet to move. */
      sheet: string;
      /** Its new tab position, from 0. */
      index: number;
    }
  /** Rows of `range` repeating an earlier row's values in `columns` (all of the range's when left out) removed. */
  | {
      /** The edit's kind. */
      op: "removeDuplicates";
      /** The rows to check, the header row left out. */
      range: string;
      /** The column letters compared, such as `["A", "C"]`. */
      columns?: string[];
    }
  /** Text to Columns on one column: each text cell split at `delimiter` ("," when left out), its parts written rightwards. */
  | {
      /** The edit's kind. */
      op: "splitColumn";
      /** The column of cells to split. */
      range: string;
      /** Where to split; `","` by default. */
      delimiter?: string;
    }
  /** Each text cell of `range` with whitespace gone from its ends and inner runs made one space. */
  | {
      /** The edit's kind. */
      op: "trimWhitespace";
      /** The cells to trim. */
      range: string;
    };

/** An edit of the workbook saved at `path`, instead of a new one: only the cells and sheets that change.
 *  With `baseVersion`, the edit is refused when the file is no longer that version. */
export type SpreadsheetEditArgs = Omit<SpreadsheetArgs, "sheets" | "xlsx"> & {
  /** The saved workbook's path, as a reply named it. */
  path: string;
  /** The changes, applied in order. */
  edits: SpreadsheetEdit[];
  /** The version a reply named; the edits are refused when the file has changed since. */
  baseVersion?: string;
};

/** What the View sends through `useRuntime().dispatch`. A save with `baseVersion` is written
 *  only while the file still holds that version, so it cannot overwrite a change made since. */
export type SpreadsheetDispatchArgs =
  | {
      /** Read the workbook at `path`. */
      kind: "loadSpreadsheet";
      /** The workbook's workspace-relative path. */
      path: string;
    }
  | {
      /** Write `sheets` to `path`. */
      kind: "saveSpreadsheet";
      /** The workbook's workspace-relative path. */
      path: string;
      /** The workbook to write. */
      sheets: SpreadsheetSheet[];
      /** The version the View last read; the save is refused when the file has changed since. */
      baseVersion?: string;
    };

/** What a load or save dispatch answers. `version` names the file's content as the answer
 *  leaves it. With `conflict`, the save was not written: the file had changed since
 *  `baseVersion`, and `sheets` is the file as it is now. */
export interface SpreadsheetFileData {
  /** The workbook, or the path it is saved at. */
  sheets: SpreadsheetSheet[] | string;
  /** The file's content version, as the answer leaves it. */
  version: string;
  /** Set when a save was not written because the file had changed since `baseVersion`. */
  conflict?: true;
}
