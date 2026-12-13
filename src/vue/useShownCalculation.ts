// The shown sheet calculated as the card draws it, the rows each sheet's filter hides left out of SUBTOTAL and AGGREGATE
// (core/filteredEngineSheets.ts): on the shown sheet the rows its card filter hides, on another the rows of the view it
// opens with. Without a filtered row anywhere it is the unfiltered calculation itself, at no extra cost.

import { computed, type Ref } from "vue";
import { prefersDayFirst } from "agentcalc/internal/index";
import type { SheetData } from "agentcalc/internal/types";
import { engineSheetsOf } from "../core/engineSheets";
import { openingFilters, rowsFilteredOut, withFilteredRows } from "../core/filteredEngineSheets";
import { calculatedShownTexts, calculatedValues } from "../core/shownTexts";
import { displayTexts } from "./copyRange";
import { calculatedAt, type ActiveCalculationSources, type useActiveCalculation } from "./useActiveCalculation";

export interface ShownCalculationSources extends ActiveCalculationSources {
  /** The rows the card's filter hides on the shown sheet, matched against `unfiltered`'s texts; null when it filters nothing. */
  cardFilteredRows: Ref<ReadonlySet<number> | null>;
  unfiltered: ReturnType<typeof useActiveCalculation>;
}

export function useShownCalculation({ resolvedSheets, activeSheetIndex, customFunctions, locale, cardFilteredRows, unfiltered }: ShownCalculationSources) {
  // Another sheet's filter is matched only when it has one, against its texts in the form a saved filter keeps.
  const otherSheetsRows = computed(() => {
    const sheets = resolvedSheets.value;
    const filters = openingFilters(sheets).map((each, index) => (index === activeSheetIndex.value ? [] : each));
    return rowsFilteredOut(
      filters,
      (index) => calculatedShownTexts(sheets, index, customFunctions.value),
      (index) => calculatedValues(sheets, index, customFunctions.value),
    );
  });
  /** The workbook for the engine with its filtered rows; null when no sheet filters a row. */
  const engineSheets = computed((): SheetData[] | null => {
    const rows = otherSheetsRows.value.map((each, index) => (index === activeSheetIndex.value ? (cardFilteredRows.value ?? undefined) : each));
    const filtered = withFilteredRows(engineSheetsOf(resolvedSheets.value), rows);
    return filtered.some((sheet) => sheet.filteredRows !== undefined) ? filtered : null;
  });
  const calculate = (sheets: SheetData[], skipFormatting: boolean) =>
    calculatedAt(sheets, activeSheetIndex.value, customFunctions.value, { skipFormatting, preferDDMMYYYY: prefersDayFirst(locale.value) });
  const unformatted = computed(() => (engineSheets.value === null ? null : calculate(engineSheets.value, true)));
  const values = computed((): unknown[][] => unformatted.value?.data ?? unfiltered.values.value);
  const spills = computed(() => (unformatted.value === null ? unfiltered.spills.value : (unformatted.value.spills ?? [])));
  const texts = computed(() => (engineSheets.value === null ? unfiltered.texts.value : displayTexts(calculate(engineSheets.value, false).data)));
  return { engineSheets, values, spills, texts };
}
