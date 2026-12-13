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

export type SpreadsheetCellValue = string | number | boolean;

export interface SpreadsheetCell {
  v: SpreadsheetCellValue; // Value - if string starts with "=", it's a formula
  f?: string; // Format code (e.g., "$#,##0.00", "0.00%", "#,##0")
  /** Style as written: bold, colours, alignment, border (`readCellStyle` reads it; an unreadable part is ignored). */
  s?: unknown;
  /** Rich text: runs of the text in `v`, each `{ t, s? }` with the font parts it sets over `s` (cellRuns.ts reads them). */
  runs?: unknown;
}

/** A cell as a stored workbook actually holds it. The engine's `normalizeData`
 *  folds all four forms, and models and hand edits write all four, so a
 *  workbook read back off disk cannot promise `{ v }` for every cell. The tool
 *  SCHEMA is deliberately stricter — it says what a caller should emit, not
 *  what an existing file may contain. */
export type StorableCell = SpreadsheetCell | { v?: null; f?: string; s?: unknown } | SpreadsheetCellValue | null;

export interface SpreadsheetSheet {
  name: string;
  data: StorableCell[][];
  /** Functions this workbook defines, usable from any of its sheets (#114). */
  functions?: CustomFunctionSpec[];
  /** Highlight rules, colour scales and data bars, in priority order (conditionalFormat.ts). */
  conditionalFormats?: unknown;
  /** Saved filter views, the one the sheet opens with, and slicers (filterViews.ts). */
  filterViews?: unknown;
  activeFilterView?: unknown;
  slicers?: unknown;
  /** Excel tables on this sheet, which formulas on any sheet name by structure: =SUM(Sales[Amount]) (#1090). */
  tables?: TableSpec[];
  /** Notes on cells, `{ cell, text, author? }` as written (cellNotes.ts reads them; an unreadable one is left out). */
  notes?: unknown;
  /** Data validation rules: lists, checkboxes and input rules, in the order written (dataValidation.ts). */
  validations?: unknown;
  /** Column widths and hidden columns, row heights and hidden rows, and frozen panes (sheetLayout.ts). */
  columns?: unknown;
  rows?: unknown;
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
  sheets: SpreadsheetSheet[] | string;
}

/** Where a sheet's cells come from when a tool call loads them from CSV or TSV instead of giving `data`:
 *  a file under `artifacts/` in the workspace, or the text itself. */
export interface CsvSource {
  file?: string;
  text?: string;
  /** `,` `\t` `;` or `|`; detected from the first record when not given. */
  delimiter?: string;
  /** The reading options csvOptions.ts checks, as pandas `read_csv` names them. */
  encoding?: string;
  decimal?: CsvDecimalMark;
  thousands?: CsvGroupSeparator | null;
  naValues?: string[];
  skipRows?: number;
  header?: number | null;
  comment?: string | null;
  skipFooter?: number;
}

/** A sheet a tool call fills from CSV; its `data` is built from the rows before anything reads it. */
export interface CsvSheet {
  name: string;
  csv: CsvSource;
  functions?: CustomFunctionSpec[];
  /** As on a sheet given with `data`: the workbook's iterative calculation. */
  iterativeCalculation?: unknown;
  /** Excel tables on this sheet, which formulas on any sheet name by structure: =SUM(Sales[Amount]) (#1090). */
  tables?: TableSpec[];
}

/** A sheet whose cells a tool call loads from JSON or JSON Lines, flattened as pandas `json_normalize` does. */
export interface JsonSheet extends Omit<CsvSheet, "csv"> {
  json: { file?: string; text?: string; lines?: boolean; sep?: string; maxLevel?: number };
}

/** A workbook a tool call opens: an .xlsx, .xlsm, .xls or .ods file under `artifacts/` in the workspace. */
export interface XlsxSource {
  file: string;
}

export interface SpreadsheetArgs {
  title: string;
  /** Optional when `xlsx` opens a workbook; then these are added after its sheets. */
  /** A sheet gives its cells in data, or loads them from csv, json, or parquet (a .parquet file under `artifacts/`). */
  sheets?: (SpreadsheetSheet | CsvSheet | JsonSheet | (Omit<CsvSheet, "csv"> & { parquet: { file: string } }))[];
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
  tornado?: { cell: string; change?: number; inputs?: { cell: string; low: number; high: number }[] }[];
  /** Monte Carlo simulations: each input drawn from its distribution in every trial, the result cells summarised. */
  simulate?: {
    cells: string[];
    inputs: ({ cell: string; distribution: SimulationDistributionName } & Record<string, unknown>)[];
    trials?: number;
    seed?: number;
    percentiles?: number[];
    below?: number[];
    above?: number[];
    correlations?: { cells: string[]; rho: number }[];
  }[];
  /** Goal seeks: which value of `changing` makes the formula cell `cell` equal `value`. */
  goalSeek?: { cell: string; value: number; changing: string }[];
  /** Data tables: the output cells' values for each value of one input cell, or each pair of values of two. */
  sensitivity?: { cells: string[]; inputs: { cell: string; values: SpreadsheetCellValue[] }[] }[];
  /** Scenario summaries: the result cells' values with each scenario written in, the sheet's own `scenarios` or those given by name. */
  scenarioSummary?: { sheet: string; cells: string[]; scenarios?: Record<string, Record<string, SpreadsheetCellValue>> }[];
  /** Solves: maximise, minimise or reach a value in `objective` by changing cells, under constraints such as "Model!E1 <= 100". */
  solve?: {
    objective: string;
    goal: "max" | "min" | "value";
    value?: number;
    changing: string[];
    constraints?: string[];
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
  settings?: { locale?: string | null; dateOrder?: string | null };
  /** Files to write once the workbook is made or edited: an .xlsx of the whole workbook, or a .csv of one sheet. */
  export?: { file: string; sheet?: string }[];
}

/** The distributions a simulation input may be drawn from. */
type SimulationDistributionName =
  "normal" | "uniform" | "triangular" | "lognormal" | "discrete" | "gamma" | "weibull" | "expon" | "beta" | "pert" | "empirical";

/** One cell an edit writes: a cell object, a bare value, or null to leave the cell as it is. */
export type SpreadsheetEditCell = { v?: SpreadsheetCellValue; f?: string; s?: unknown } | SpreadsheetCellValue | null;

/** One change to a saved workbook. A cell without a sheet name is on the first sheet. */
export type SpreadsheetEdit =
  | { op: "set"; cell: string; v?: SpreadsheetCellValue; f?: string; s?: unknown }
  | { op: "setRows"; cell: string; rows: SpreadsheetEditCell[][] }
  | { op: "clear"; range: string }
  | { op: "fill"; from: string; range: string }
  /** Each formula of `range`, and each cell an answer spills into, replaced by the value it calculates to (Paste Special > Values). */
  | { op: "pasteValues"; range: string }
  /** The cells of `range` cut and pasted with their top-left at the cell `to`, references to them following (Cut and Paste). */
  | { op: "move"; range: string; to: string }
  /** Rows of `range` reordered by each level of `by` in turn; a column letter of the range, ascending unless `descending`. */
  | { op: "sort"; range: string; by: { column: string; descending?: boolean }[] }
  | { op: "appendRows"; sheet: string; rows: SpreadsheetEditCell[][] }
  | { op: "addSheet"; name: string; rows?: SpreadsheetEditCell[][] }
  | { op: "renameSheet"; sheet: string; name: string }
  | { op: "deleteSheet"; sheet: string }
  /** The sheet's objects, each as a sheet of a new workbook gives it: a field given replaces the saved one, null removes it. */
  | ({ op: "setSheet"; sheet: string } & Partial<Record<SheetObjectField, unknown>>)
  /** Rows or columns as Excel selects them: `Data!5:7`, `B:C`, `Data!4`; every formula on every sheet follows. */
  | { op: "insertRows" | "deleteRows" | "insertColumns" | "deleteColumns"; range: string }
  /** Excel's Group: each row (`Model!5:20`) or column (`Model!B:D`) of range one outline level deeper (outlineGroup.ts). */
  | { op: "groupRows" | "groupColumns"; range: string }
  /** Find and replace in `range`, on `sheet`, or on every sheet (Google Sheets' FindReplaceRequest). */
  | {
      op: "replace";
      find: string;
      replacement: string;
      range?: string;
      sheet?: string;
      matchCase?: boolean;
      matchEntireCell?: boolean;
      searchByRegex?: boolean;
      includeFormulas?: boolean;
    }
  /** A copy of `sheet` named `name`, right after it, its formulas naming the sheet naming the copy. */
  | { op: "duplicateSheet"; sheet: string; name: string }
  /** `sheet` moved to tab position `index`, counting from 0. */
  | { op: "moveSheet"; sheet: string; index: number }
  /** Rows of `range` repeating an earlier row's values in `columns` (all of the range's when left out) removed. */
  | { op: "removeDuplicates"; range: string; columns?: string[] }
  /** Text to Columns on one column: each text cell split at `delimiter` ("," when left out), its parts written rightwards. */
  | { op: "splitColumn"; range: string; delimiter?: string }
  /** Each text cell of `range` with whitespace gone from its ends and inner runs made one space. */
  | { op: "trimWhitespace"; range: string };

/** An edit of the workbook saved at `path`, instead of a new one: only the cells and sheets that change.
 *  With `baseVersion`, the edit is refused when the file is no longer that version. */
export type SpreadsheetEditArgs = Omit<SpreadsheetArgs, "sheets" | "xlsx"> & { path: string; edits: SpreadsheetEdit[]; baseVersion?: string };

/** What the View sends through `useRuntime().dispatch`. A save with `baseVersion` is written
 *  only while the file still holds that version, so it cannot overwrite a change made since. */
export type SpreadsheetDispatchArgs =
  { kind: "loadSpreadsheet"; path: string } | { kind: "saveSpreadsheet"; path: string; sheets: SpreadsheetSheet[]; baseVersion?: string };

/** What a load or save dispatch answers. `version` names the file's content as the answer
 *  leaves it. With `conflict`, the save was not written: the file had changed since
 *  `baseVersion`, and `sheets` is the file as it is now. */
export interface SpreadsheetFileData {
  sheets: SpreadsheetSheet[] | string;
  version: string;
  conflict?: true;
}
