// The shown sheet calculated for what the View reads beside the rendered table: its values and spills
// without display formatting, for the selection's figures and the cells' format colours, and its text
// as the card shows it, for copy and find. Both are lazy, so the sheet is calculated again only while
// one of them is in use.

import { computed, type Ref } from "vue";
import type { SpreadsheetSheet } from "../core/types";
import { calculateSheet, normalizeData, prefersDayFirst, type SheetData } from "../engine";
import { calculateWith } from "../engine/customFunctions";
import type { CalculatedSheet } from "../engine/types";
import type { SpillArea } from "../engine/spillAreas";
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
  const calculateActive = (skipFormatting: boolean): Pick<CalculatedSheet, "data" | "spills"> => {
    const sheets = resolvedSheets.value.map(toEngineSheet);
    const sheet = sheets[activeSheetIndex.value];
    if (!sheet) return { data: [] };
    const options = { skipFormatting, preferDDMMYYYY: prefersDayFirst(locale.value) };
    return calculateWith(customFunctions.value, () => calculateSheet(sheet, sheets, options));
  };
  const unformatted = computed(() => calculateActive(true));
  const values = computed((): unknown[][] => unformatted.value.data);
  // The tables formulas spilled, whose cells show in their formula's format.
  const spills = computed((): readonly SpillArea[] => unformatted.value.spills ?? []);
  const texts = computed(() => displayTexts(calculateActive(false).data));
  const storedData = computed((): readonly (readonly unknown[])[] => resolvedSheets.value[activeSheetIndex.value]?.data ?? []);
  return { values, spills, texts, storedData };
}
