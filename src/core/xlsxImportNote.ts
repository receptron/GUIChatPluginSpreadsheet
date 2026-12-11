// The reply's sentences about a workbook opened from an .xlsx file: what was loaded, and everything the
// agent should know was cut, left out or changed on the way. Pure.

import type { FormulaBlocker } from "./xlsxFormulaImport";
import { type ImportedSheetReport, type WorkbookImportReport } from "./xlsxWorkbook";
import { importLimitsText } from "./importCellBudget";
import { cutText } from "./cutText";
import { listedFew, sheetSentences } from "./listedFew";
import type { RefusedTable } from "./xlsxTableImport";
import type { NameNotKept } from "./xlsxNameImport";

/** The file's Excel tables: those read as sheets' tables, and those not kept with why. */
export interface TablesOpened {
  read: string[];
  refused: RefusedTable[];
}

const NO_TABLES: TablesOpened = { read: [], refused: [] };

/** The most names a sentence lists before saying how many more there are. */
const LISTED_NAMES = 10;

const quotedName = (name: string): string => JSON.stringify(cutText(name));

const quoted = (names: readonly string[]): string => listedFew(names.map(quotedName), ", ", LISTED_NAMES);

const counted = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

const sheetSummary = (sheet: ImportedSheetReport): string =>
  `${quotedName(sheet.name)} (${counted(sheet.rows, "row", "rows")}, ${counted(sheet.columns, "column", "columns")}, ${counted(sheet.formulas, "formula", "formulas")})`;

const cutNote = (sheet: ImportedSheetReport): string =>
  sheet.rows < sheet.totalRows
    ? ` Only the first ${sheet.rows} of the ${sheet.totalRows} rows of sheet ${quotedName(sheet.name)} were loaded: a sheet takes at most ${importLimitsText()} from a workbook.`
    : "";

const BLOCKER_TEXTS: Readonly<Record<FormulaBlocker, string>> = {
  external: "reading other workbooks",
  table: "using Excel tables' structured references",
  name: "using defined names",
};
const BLOCKERS: readonly FormulaBlocker[] = ["external", "table", "name"];

/** The sentence about formulas kept as their saved values, or "" when there were none. */
function keptAsValuesNote(report: WorkbookImportReport): string {
  const reasons = BLOCKERS.filter((blocker) => report.keptAsValues[blocker] > 0);
  if (reasons.length === 0) return "";
  const parts = reasons.map((blocker) => `${counted(report.keptAsValues[blocker], "formula", "formulas")} ${BLOCKER_TEXTS[blocker]}`);
  const names = report.namesRead.length > 0 ? ` (${quoted(report.namesRead)})` : "";
  return ` ${parts.join(", ")}${names} could not be kept as formulas here, so those cells hold the values Excel saved and no longer recalculate.`;
}

/** The sentences about the file's Excel tables: those read, and those kept as plain cells with why. */
function tablesNote({ read, refused }: TablesOpened): string {
  const refusals = refused.map(({ name, reason }) => `${quotedName(name)} (${cutText(reason)})`);
  return [
    read.length > 0 ? ` Excel tables read as the sheets' tables: ${quoted(read)}.` : "",
    refused.length > 0 ? ` Excel tables kept as plain cells: ${listedFew(refusals, ", ", LISTED_NAMES)}.` : "",
  ].join("");
}

/** The sentences about the sheets' own changes: hidden sheets, cut sheets, sheets left out. */
function sheetsNote(report: WorkbookImportReport): string {
  const hidden = report.sheets.filter((sheet) => sheet.hidden).map((sheet) => sheet.name);
  return [
    hidden.length > 0 ? ` Sheets hidden in Excel are shown here: ${quoted(hidden)}.` : "",
    sheetSentences(report.sheets.map(cutNote), (count) => ` ${counted(count, "more sheet was", "more sheets were")} cut the same way.`),
    report.leftOut.length > 0 ? ` Chart sheets and other sheets without cells were left out: ${quoted(report.leftOut)}.` : "",
  ].join("");
}

/** The sentence naming the workbook's defined names not kept, each with why, or "" when every name was kept. */
function namesNotKeptNote(names: readonly NameNotKept[]): string {
  if (names.length === 0) return "";
  const listed = names.map(({ name, reason }) => `${quotedName(name)} (${cutText(reason)})`);
  return ` The workbook's defined names not kept: ${listedFew(listed, ", ", LISTED_NAMES)}.`;
}

const STYLES_NOT_KEPT = " Cell styles (fonts, fills, borders) and column widths are not kept; values, formulas and number formats are.";
const LAYOUT_KEPT =
  " Values, formulas, number formats, cell styles (bold, italic, colours, fills, borders, alignment) and each sheet's layout (column widths, row heights, hidden rows and columns, frozen panes) are kept.";

/** The reply's sentences about opening `file`. `dropped` are the features the file held that were not kept; `tables` its Excel tables;
 *  `layoutKept` whether its sheets' layout was read (from an .xlsx or .xlsm). */
export function xlsxImportNote(file: string, report: WorkbookImportReport, dropped: readonly string[], tables = NO_TABLES, layoutKept = false): string {
  const opened = ` Opened ${cutText(file)}: ${counted(report.sheets.length, "sheet", "sheets")}, ${listedFew(report.sheets.map(sheetSummary), ", ", LISTED_NAMES)}.`;
  return [
    opened,
    sheetsNote(report),
    tablesNote(tables),
    keptAsValuesNote(report),
    namesNotKeptNote(report.definedNames),
    report.date1904 ? " The file used the 1904 date system; its dates were moved to the 1900 system, so they show the same days." : "",
    dropped.length > 0 ? ` Not kept from the file: ${dropped.join(", ")}.` : "",
    layoutKept ? LAYOUT_KEPT : STYLES_NOT_KEPT,
  ].join("");
}
