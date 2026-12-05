// The shown sheet calculated for what the View reads beside the rendered table: its values without
// display formatting, for the selection's figures, and its text as the card shows it, for copy and
// find. Both are lazy, so the sheet is calculated again only while one of them is in use.

import { computed, type Ref } from "vue";
import type { SpreadsheetSheet } from "../core/types";
import { calculateSheet, normalizeData, prefersDayFirst, type SheetData } from "../engine";
import { calculateWith } from "../engine/customFunctions";
import { displayTexts } from "./copyRange";
import type { useCustomFunctions } from "./useCustomFunctions";

export interface ActiveCalculationSources {
  resolvedSheets: Ref<SpreadsheetSheet[]>;
  activeSheetIndex: Ref<number>;
  customFunctions: ReturnType<typeof useCustomFunctions>;
  locale: Ref<string>;
}

const toEngineSheet = (sheet: SpreadsheetSheet): SheetData => ({ name: sheet.name, data: normalizeData(sheet.data) });

export function useActiveCalculation({ resolvedSheets, activeSheetIndex, customFunctions, locale }: ActiveCalculationSources) {
  const calculateActive = (skipFormatting: boolean): unknown[][] => {
    const sheets = resolvedSheets.value.map(toEngineSheet);
    const sheet = sheets[activeSheetIndex.value];
    if (!sheet) return [];
    const options = { skipFormatting, preferDDMMYYYY: prefersDayFirst(locale.value) };
    return calculateWith(customFunctions.value, () => calculateSheet(sheet, sheets, options)).data;
  };
  const values = computed(() => calculateActive(true));
  const texts = computed(() => displayTexts(calculateActive(false)));
  const storedData = computed((): readonly (readonly unknown[])[] => resolvedSheets.value[activeSheetIndex.value]?.data ?? []);
  return { values, texts, storedData };
}
