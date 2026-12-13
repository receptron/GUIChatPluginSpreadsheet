// An opened file's AutoFilters read back as each sheet's active filter view: the sheet's own, named AutoFilter, or,
// on a sheet with none, the filter of its one filtered Excel table, named after the table (xlsxSheetFilterChoice.ts).
// The rows the filter hides are taken out of the rows hidden by hand; with an account of the filters not read, whose
// rows stay hidden as the file has them. Pure: the package's parts come through `partText`.

import { NO_CUSTOM_FUNCTIONS } from "agentcalc/internal/customFunctions";
import { hiddenSpans, type AxisSpan } from "./axisSpans";
import { readSheetViews, storedView } from "./filterViews";
import { readSheetLayout } from "./sheetLayout";
import { calculatedShownTexts, calculatedValues } from "./shownTexts";
import { worksheetParts } from "./xlsxDataTableImport";
import { autoFilterView } from "./xlsxAutoFilterRows";
import { sheetAutoFilterMarkup, tableAutoFilterMarkup, type AutoFilterProblem, type ReadAutoFilter, type TableFilterMarkup } from "./xlsxAutoFilterMarkup";
import { sheetFilterChoice, type OpeningFilter } from "./xlsxSheetFilterChoice";
import { tablePartNamesOfSheet } from "./xlsxTableImport";
import { rowEntriesOf, withRowsShown } from "./xlsxHiddenAxes";
import { plainXmlMarkup } from "./xmlLexical";
import type { SpreadsheetSheet } from "./types";

/** The name of the view a sheet's own AutoFilter becomes. */
export const AUTO_FILTER_VIEW = "AutoFilter";

/** Why an Excel table's own filter was not read: as for a sheet's, or `another` filter on its sheet. */
export type TableFilterProblem = AutoFilterProblem | "another";

export interface AutoFilterImportReport {
  /** Sheets whose own AutoFilter opens as their active view. */
  read: string[];
  notRead: { sheet: string; problem: AutoFilterProblem }[];
  /** Excel tables whose own filter opens as their sheet's active view, named after the table. */
  tablesRead: { table: string; sheet: string }[];
  /** Excel tables whose own filter was not read. */
  tablesNotRead: { table: string; problem: TableFilterProblem }[];
}

/** The 0-based rows below `count` that `spans` hide. */
function hiddenBelow(spans: readonly AxisSpan[], count: number): Set<number> {
  const rows = hiddenSpans(spans).flatMap(({ first, last }) =>
    first >= count ? [] : Array.from({ length: Math.min(last, count - 1) - first + 1 }, (_, offset) => first + offset),
  );
  return new Set(rows);
}

/** `sheet` with the sorted rows `shown` taken out of the rows it hides, `rows` left out when it then has no entry. */
function withRowsShownIn(sheet: SpreadsheetSheet, shown: readonly number[]): SpreadsheetSheet {
  const { rows: written, ...rest } = sheet;
  const rows = rowEntriesOf(withRowsShown(readSheetLayout({ rows: written }).layout.rows, shown));
  return rows.length === 0 ? rest : { ...rest, rows };
}

/** The sheet at `index` of `sheets` with `filter` as its active view named `name`, or why it cannot open with it: a view
 *  filters every row, so one that would hide a row below the filter's range, which Excel's filter leaves alone, is not read. */
function withAutoFilter(sheets: readonly SpreadsheetSheet[], index: number, filter: ReadAutoFilter, name: string): SpreadsheetSheet | AutoFilterProblem {
  const sheet = sheets[index];
  if (sheet === undefined) return "view";
  const spans = readSheetLayout(sheet).layout.rows;
  const texts = calculatedShownTexts(sheets, index, NO_CUSTOM_FUNCTIONS);
  const hiddenInFile = hiddenBelow(spans, texts.length);
  const values = filter.columns.some(({ condition }) => condition !== undefined) ? calculatedValues(sheets, index, NO_CUSTOM_FUNCTIONS) : [];
  const { filters, hidden } = autoFilterView(texts, values, filter.columns, (row) => hiddenInFile.has(row));
  if (hidden.some((row) => row > filter.lastRow)) return "range";
  const viewed = { ...sheet, filterViews: [storedView({ name, filters, sort: null })], activeFilterView: name };
  return readSheetViews(viewed).active === null ? "view" : withRowsShownIn(viewed, hidden);
}

/** The sheet at `index` opened with `opening`, or why it was not read. */
function openedWith(sheets: readonly SpreadsheetSheet[], index: number, { table, markup }: OpeningFilter): SpreadsheetSheet | AutoFilterProblem {
  return markup.columns === null ? markup.problem : withAutoFilter(sheets, index, markup, table ?? AUTO_FILTER_VIEW);
}

interface SheetOutcome {
  sheet: SpreadsheetSheet;
  /** The filter the sheet opens with (`table` null for its own), and why it was not read, null when it was. */
  opening: { table: string | null; problem: AutoFilterProblem | null } | null;
  setAside: string[];
}

/** The filters of the tables the worksheet `part` holds, those filtering a column. */
const tableFiltersOf = (part: string, partText: (part: string) => string): TableFilterMarkup[] =>
  tablePartNamesOfSheet(part, partText).flatMap((table) => tableAutoFilterMarkup(partText(table), table) ?? []);

/** The sheet at `index`, held in the worksheet `part`, with the filter it opens with. */
function outcomeOf(sheets: readonly SpreadsheetSheet[], index: number, part: string, partText: (part: string) => string): SheetOutcome | null {
  const sheet = sheets[index];
  if (sheet === undefined) return null;
  const { opening, setAside } = sheetFilterChoice(sheetAutoFilterMarkup(partText(part)), tableFiltersOf(part, partText));
  if (opening === null) return { sheet, opening: null, setAside };
  const viewed = openedWith(sheets, index, opening);
  const problem = typeof viewed === "string" ? viewed : null;
  return { sheet: typeof viewed === "string" ? sheet : viewed, opening: { table: opening.table, problem }, setAside };
}

interface TableOutcome {
  table: string;
  sheet: string;
  problem: TableFilterProblem | null;
}

/** The table filters of one sheet's outcome: the one it opens with, and those set aside. */
function tableOutcomes({ sheet, opening, setAside }: SheetOutcome): TableOutcome[] {
  const another = setAside.map((table): TableOutcome => ({ table, sheet: sheet.name, problem: "another" }));
  return opening === null || opening.table === null ? another : [{ table: opening.table, sheet: sheet.name, problem: opening.problem }, ...another];
}

/** What `outcomes` read and left out. */
function reportOf(outcomes: readonly SheetOutcome[]): AutoFilterImportReport {
  const own = outcomes.flatMap(({ sheet, opening }) => (opening === null || opening.table !== null ? [] : [{ sheet: sheet.name, problem: opening.problem }]));
  const tables = outcomes.flatMap(tableOutcomes);
  return {
    read: own.filter(({ problem }) => problem === null).map(({ sheet }) => sheet),
    notRead: own.flatMap(({ sheet, problem }) => (problem === null ? [] : [{ sheet, problem }])),
    tablesRead: tables.filter(({ problem }) => problem === null).map(({ table, sheet }) => ({ table, sheet })),
    tablesNotRead: tables.flatMap(({ table, problem }) => (problem === null ? [] : [{ table, problem }])),
  };
}

/** `sheets` with each worksheet's AutoFilter, or its one filtered table's filter, as its active view, and what was read
 *  and left out; `partText` gives a part's text. */
export function withImportedAutoFilters(
  sheets: readonly SpreadsheetSheet[],
  partText: (part: string) => string,
): { sheets: SpreadsheetSheet[]; report: AutoFilterImportReport } {
  const sheetParts = worksheetParts(plainXmlMarkup(partText("xl/workbook.xml")), plainXmlMarkup(partText("xl/_rels/workbook.xml.rels")));
  const outcomes = sheets.map((sheet, index) => {
    const part = sheetParts.get(sheet.name);
    return part === undefined ? null : outcomeOf(sheets, index, part, partText);
  });
  const report = reportOf(outcomes.flatMap((outcome) => (outcome === null ? [] : [outcome])));
  return { sheets: sheets.map((sheet, index) => outcomes[index]?.sheet ?? sheet), report };
}
