// The reply's sentences about a workbook opened from an .xlsx file: what was loaded, and everything the
// agent should know was cut, left out or changed on the way. Pure.

import type { FormulaBlocker } from "./xlsxFormulaImport";
import { MAX_XLSX_CELLS, type ImportedSheetReport, type WorkbookImportReport } from "./xlsxWorkbook";
import { cutText } from "./cutText";

/** The most names a sentence lists before saying how many more there are. */
const LISTED_NAMES = 10;

const quotedName = (name: string): string => JSON.stringify(cutText(name));

const quoted = (names: readonly string[]): string => {
  const listed = names.slice(0, LISTED_NAMES).map(quotedName);
  return names.length > LISTED_NAMES ? `${listed.join(", ")} and ${names.length - LISTED_NAMES} more` : listed.join(", ");
};

const counted = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

const sheetSummary = (sheet: ImportedSheetReport): string =>
  `${quotedName(sheet.name)} (${counted(sheet.rows, "row", "rows")}, ${counted(sheet.columns, "column", "columns")}, ${counted(sheet.formulas, "formula", "formulas")})`;

const cutNote = (sheet: ImportedSheetReport): string =>
  sheet.rows < sheet.totalRows
    ? ` Only the first ${sheet.rows} of the ${sheet.totalRows} rows of sheet ${quotedName(sheet.name)} were loaded: a sheet takes at most ${MAX_XLSX_CELLS} cells from a workbook.`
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

/** The sentences about the sheets' own changes: hidden sheets, cut sheets, legacy arrays. */
function sheetsNote(report: WorkbookImportReport): string {
  const hidden = report.sheets.filter((sheet) => sheet.hidden).map((sheet) => sheet.name);
  const legacy = report.sheets.reduce((total, sheet) => total + sheet.legacyArrays, 0);
  return [
    hidden.length > 0 ? ` Sheets hidden in Excel are shown here: ${quoted(hidden)}.` : "",
    ...report.sheets.map(cutNote),
    report.leftOut.length > 0 ? ` Chart sheets and other sheets without cells were left out: ${quoted(report.leftOut)}.` : "",
    legacy > 0
      ? ` ${counted(legacy, "legacy array formula", "legacy array formulas")} (Ctrl+Shift+Enter) over several cells ${legacy === 1 ? "was" : "were"} kept at the top-left cell only: its answer spills from there as far as it reaches, rather than filling the range Excel fixed for it.`
      : "",
  ].join("");
}

/** The reply's sentences about opening `file`. `dropped` are the features the file held that were not kept. */
export function xlsxImportNote(file: string, report: WorkbookImportReport, dropped: readonly string[]): string {
  const opened = ` Opened ${cutText(file)}: ${counted(report.sheets.length, "sheet", "sheets")}, ${report.sheets.map(sheetSummary).join(", ")}.`;
  const read = new Set(report.namesRead.map((name) => name.toUpperCase()));
  const unusedNames = report.definedNames.filter((name) => !read.has(name.toUpperCase()));
  return [
    opened,
    sheetsNote(report),
    keptAsValuesNote(report),
    unusedNames.length > 0 ? ` The workbook's defined names are not kept: ${quoted(unusedNames)}.` : "",
    report.date1904 ? " The file used the 1904 date system; its dates were moved to the 1900 system, so they show the same days." : "",
    dropped.length > 0 ? ` Not kept from the file: ${dropped.join(", ")}.` : "",
    " Cell styles (fonts, fills, borders) and column widths are not kept; values, formulas and number formats are.",
  ].join("");
}
