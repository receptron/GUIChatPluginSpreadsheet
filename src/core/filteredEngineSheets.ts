// The workbook for the engine with the rows each sheet's filter hides, which SUBTOTAL and AGGREGATE leave out
// (engine/filteredRows.ts). A filter matches the texts its sheet shows calculated with no row filtered: Excel applies
// a filter once and calculates the totals after, so a total in a filtered column never decides which rows it hides.
// While a sheet filters, its rows hidden by hand below the header count as filtered too (engine/filterRangeRows.ts).

import type { SheetData } from "agentcalc/internal/index";
import type { CustomFunctionSet } from "agentcalc/internal/customFunctions";
import { filteredSpans } from "agentcalc/internal/filteredRows";
import { filteredWithHiddenIn } from "agentcalc/internal/filterRangeRows";
import type { RowSpan } from "agentcalc/internal/types";
import { engineSheetsOf } from "./engineSheets";
import { holdsCondition, rowsHiddenByFilters } from "./filterViewRows";
import { readSheetViews } from "./filterViews";
import type { ViewColumnFilter } from "./viewColumnFilter";
import { calculatedShownTexts, calculatedValues } from "./shownTexts";
import type { SpreadsheetSheet } from "./types";

type Texts = readonly (readonly string[])[];
type Values = readonly (readonly unknown[])[];

/** The rows a filter view filters: every row below the header (filterViewRows.ts). */
const VIEW_ROWS: RowSpan = { first: 1, last: Number.POSITIVE_INFINITY };

/** `engineSheets` with `rowsBySheet[index]` as each sheet's filtered rows, beside the rows it hides by hand below the
 *  header; a sheet given no rows (no filter) is as it was, and so is one left with no filtered row. */
export function withFilteredRows(engineSheets: readonly SheetData[], rowsBySheet: readonly (Iterable<number> | undefined)[]): SheetData[] {
  return engineSheets.map((sheet, index) => {
    const rows = rowsBySheet[index];
    if (rows === undefined) return sheet;
    const spans = filteredWithHiddenIn(filteredSpans(rows), sheet.hiddenRows, VIEW_ROWS);
    return spans.length === 0 ? sheet : { ...sheet, filteredRows: spans };
  });
}

/** The rows `filtersBySheet` hide on each sheet, matched against `textsOf(index)`, read only for a sheet with filters, and
 *  `valuesOf(index)`, read only for one with a condition. */
export const rowsFilteredOut = (
  filtersBySheet: readonly (readonly ViewColumnFilter[])[],
  textsOf: (index: number) => Texts,
  valuesOf: (index: number) => Values,
): (Set<number> | undefined)[] =>
  filtersBySheet.map((filters, index) =>
    filters.length === 0 ? undefined : rowsHiddenByFilters(textsOf(index), filters, holdsCondition(filters) ? valuesOf(index) : []),
  );

/** The filters each sheet opens with: its active view's, none for a sheet without one. */
export const openingFilters = (sheets: readonly SpreadsheetSheet[]): (readonly ViewColumnFilter[])[] =>
  sheets.map((sheet) => readSheetViews(sheet).active?.filters ?? []);

/** The workbook for the engine (engineSheets.ts), each sheet's rows filtered as `filtersBySheet` say, in the form a
 *  saved filter keeps (filterTextForms.ts); by default the filters the sheets open with. */
export function filteredEngineSheetsOf(
  sheets: readonly SpreadsheetSheet[],
  functions: CustomFunctionSet,
  filtersBySheet: readonly (readonly ViewColumnFilter[])[] = openingFilters(sheets),
): SheetData[] {
  const rows = rowsFilteredOut(
    filtersBySheet,
    (index) => calculatedShownTexts(sheets, index, functions),
    (index) => calculatedValues(sheets, index, functions),
  );
  return withFilteredRows(engineSheetsOf(sheets), rows);
}
