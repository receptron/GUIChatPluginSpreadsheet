// The workbook for the engine with the rows each sheet's filter hides, which SUBTOTAL and AGGREGATE leave out
// (engine/filteredRows.ts). A filter matches the texts its sheet shows calculated with no row filtered: Excel applies
// a filter once and calculates the totals after, so a total in a filtered column never decides which rows it hides.

import type { SheetData } from "../engine";
import type { CustomFunctionSet } from "../engine/customFunctions";
import { filteredSpans } from "../engine/filteredRows";
import { engineSheetsOf } from "./engineSheets";
import { holdsCondition, rowsHiddenByFilters } from "./filterViewRows";
import { readSheetViews, type ViewColumnFilter } from "./filterViews";
import { calculatedShownTexts, calculatedValues } from "./shownTexts";
import type { SpreadsheetSheet } from "./types";

type Texts = readonly (readonly string[])[];
type Values = readonly (readonly unknown[])[];

/** `engineSheets` with `rowsBySheet[index]` as each sheet's filtered rows; a sheet with none is as it was. */
export function withFilteredRows(engineSheets: readonly SheetData[], rowsBySheet: readonly (Iterable<number> | undefined)[]): SheetData[] {
  return engineSheets.map((sheet, index) => {
    const spans = filteredSpans(rowsBySheet[index] ?? []);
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
