// An opened file's sheet-level AutoFilters read back as each sheet's active filter view, named AutoFilter, the rows
// the filter hides taken out of the rows hidden by hand; with an account of the filters not read, whose rows stay
// hidden as the file has them. Pure: the package's parts come through `partText`.

import { NO_CUSTOM_FUNCTIONS } from "../engine/customFunctions";
import { hiddenSpans, type AxisSpan } from "./axisSpans";
import { readSheetViews, storedView } from "./filterViews";
import { readSheetLayout } from "./sheetLayout";
import { calculatedShownTexts } from "./shownTexts";
import { worksheetParts } from "./xlsxDataTableImport";
import { autoFilterView } from "./xlsxAutoFilterRows";
import { filteredTables, sheetAutoFilterMarkup, type AutoFilterProblem, type ReadAutoFilter } from "./xlsxAutoFilterMarkup";
import { rowEntriesOf, withRowsShown } from "./xlsxHiddenAxes";
import { plainXmlMarkup } from "./xmlLexical";
import type { SpreadsheetSheet } from "./types";

/** The name of the view an opened AutoFilter becomes. */
export const AUTO_FILTER_VIEW = "AutoFilter";

export interface AutoFilterImportReport {
  /** Sheets whose AutoFilter opens as their active view. */
  read: string[];
  notRead: { sheet: string; problem: AutoFilterProblem }[];
  /** Excel tables whose own filter was not read. */
  tables: string[];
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

/** The sheet at `index` of `sheets` with `filter` as its active view, or why it cannot open with it: a view filters every
 *  row, so one that would hide a row below the filter's range, which Excel's filter leaves alone, is not read. */
function withAutoFilter(sheets: readonly SpreadsheetSheet[], index: number, filter: ReadAutoFilter): SpreadsheetSheet | AutoFilterProblem {
  const sheet = sheets[index];
  if (sheet === undefined) return "view";
  const spans = readSheetLayout(sheet).layout.rows;
  const texts = calculatedShownTexts(sheets, index, NO_CUSTOM_FUNCTIONS);
  const hiddenInFile = hiddenBelow(spans, texts.length);
  const { filters, hidden } = autoFilterView(texts, filter.columns, (row) => hiddenInFile.has(row));
  if (hidden.some((row) => row > filter.lastRow)) return "range";
  const viewed = { ...sheet, filterViews: [storedView({ name: AUTO_FILTER_VIEW, filters, sort: null })], activeFilterView: AUTO_FILTER_VIEW };
  return readSheetViews(viewed).active === null ? "view" : withRowsShownIn(viewed, hidden);
}

type SheetOutcome = { sheet: SpreadsheetSheet; problem: AutoFilterProblem | null } | null;

/** The sheet at `index` with the AutoFilter its markup holds, or null when it holds none. */
function outcomeOf(sheets: readonly SpreadsheetSheet[], index: number, sheetXml: string): SheetOutcome {
  const markup = sheetAutoFilterMarkup(sheetXml);
  const sheet = sheets[index];
  if (markup === null || sheet === undefined) return null;
  if (markup.columns === null) return { sheet, problem: markup.problem };
  const viewed = withAutoFilter(sheets, index, markup);
  return typeof viewed === "string" ? { sheet, problem: viewed } : { sheet: viewed, problem: null };
}

/** `sheets` with each worksheet's AutoFilter as its active view, and what was read and left out; `parts` are the
 *  package's part names and `partText` gives a part's text. */
export function withImportedAutoFilters(
  sheets: readonly SpreadsheetSheet[],
  parts: readonly string[],
  partText: (part: string) => string,
): { sheets: SpreadsheetSheet[]; report: AutoFilterImportReport } {
  const sheetParts = worksheetParts(plainXmlMarkup(partText("xl/workbook.xml")), plainXmlMarkup(partText("xl/_rels/workbook.xml.rels")));
  const outcomes = sheets.map((sheet, index) => {
    const part = sheetParts.get(sheet.name);
    return part === undefined ? null : outcomeOf(sheets, index, partText(part));
  });
  const found = outcomes.flatMap((outcome) => (outcome === null ? [] : [outcome]));
  const report: AutoFilterImportReport = {
    read: found.filter(({ problem }) => problem === null).map(({ sheet }) => sheet.name),
    notRead: found.flatMap(({ sheet, problem }) => (problem === null ? [] : [{ sheet: sheet.name, problem }])),
    tables: filteredTables(parts, partText),
  };
  return { sheets: sheets.map((sheet, index) => outcomes[index]?.sheet ?? sheet), report };
}
