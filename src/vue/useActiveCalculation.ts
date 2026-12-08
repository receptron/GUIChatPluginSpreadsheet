// The shown sheet calculated for what the View reads beside the rendered table: its values and spills
// without display formatting, for the selection's figures and the cells' format colours, and its text
// as the card shows it, for copy and find. Both are lazy, so the sheet is calculated again only while
// one of them is in use.

import { computed, type Ref } from "vue";
import type { SpreadsheetSheet } from "../core/types";
import { calculateSheet, prefersDayFirst } from "../engine";
import { toEngineSheet } from "../core/engineSheets";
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

export function useActiveCalculation({ resolvedSheets, activeSheetIndex, customFunctions, locale }: ActiveCalculationSources) {
  const calculateActive = (skipFormatting: boolean, preferDDMMYYYY = prefersDayFirst(locale.value)): Pick<CalculatedSheet, "data" | "spills"> => {
    const sheets = resolvedSheets.value.map(toEngineSheet);
    const sheet = sheets[activeSheetIndex.value];
    if (!sheet) return { data: [] };
    const options = { skipFormatting, preferDDMMYYYY };
    return calculateWith(customFunctions.value, () => calculateSheet(sheet, sheets, options));
  };
  const unformatted = computed(() => calculateActive(true));
  const values = computed((): unknown[][] => unformatted.value.data);
  // The tables formulas spilled, whose cells show in their formula's format.
  const spills = computed((): readonly SpillArea[] => unformatted.value.spills ?? []);
  const texts = computed(() => displayTexts(calculateActive(false).data));
  // The text with dates month-first, the form a saved filter keeps (filterTextForms.ts); the card's own when it reads month-first.
  const workbookTexts = computed(() => (prefersDayFirst(locale.value) ? displayTexts(calculateActive(false, false).data) : texts.value));
  const storedData = computed((): readonly (readonly unknown[])[] => resolvedSheets.value[activeSheetIndex.value]?.data ?? []);
  return { values, spills, texts, workbookTexts, storedData };
}
