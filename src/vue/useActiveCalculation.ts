// The shown sheet calculated with no row filtered, for what the View's filters read: the values and text a filter
// matches and lists, in the card's form and the workbook's (useShownCalculation.ts calculates it as it is drawn).
// Each is lazy, so the sheet is calculated again only while one of them is in use.

import { computed, type Ref } from "vue";
import type { SpreadsheetSheet } from "../core/types";
import { calculateSheet, prefersDayFirst } from "agentcalc/internal/index";
import { engineSheetsOf } from "../core/engineSheets";
import { calculateWith, type CustomFunctionSet } from "agentcalc/internal/customFunctions";
import type { CalculatedSheet, SheetData } from "agentcalc/internal/types";
import type { SpillArea } from "agentcalc/internal/spillAreas";
import { displayTexts } from "./copyRange";
import type { useCustomFunctions } from "./useCustomFunctions";

export interface ActiveCalculationSources {
  resolvedSheets: Ref<SpreadsheetSheet[]>;
  activeSheetIndex: Ref<number>;
  customFunctions: ReturnType<typeof useCustomFunctions>;
  locale: Ref<string>;
}

/** How the card calculates: with or without display formatting, and in which date order. */
export interface CardCalculation {
  skipFormatting: boolean;
  preferDDMMYYYY: boolean;
}

/** Sheet `index` of the engine's `sheets` calculated with the workbook's own `functions`. */
export function calculatedAt(
  sheets: SheetData[],
  index: number,
  functions: CustomFunctionSet,
  options: CardCalculation,
): Pick<CalculatedSheet, "data" | "spills"> {
  const sheet = sheets[index];
  return sheet ? calculateWith(functions, () => calculateSheet(sheet, sheets, options)) : { data: [] };
}

export function useActiveCalculation({ resolvedSheets, activeSheetIndex, customFunctions, locale }: ActiveCalculationSources) {
  const calculateActive = (skipFormatting: boolean, preferDDMMYYYY = prefersDayFirst(locale.value)): Pick<CalculatedSheet, "data" | "spills"> =>
    calculatedAt(engineSheetsOf(resolvedSheets.value), activeSheetIndex.value, customFunctions.value, { skipFormatting, preferDDMMYYYY });
  const unformatted = computed(() => calculateActive(true));
  const values = computed((): unknown[][] => unformatted.value.data);
  // The tables formulas spilled, whose cells show in their formula's format.
  const spills = computed((): readonly SpillArea[] => unformatted.value.spills ?? []);
  const texts = computed(() => displayTexts(calculateActive(false).data));
  // The text in the form a saved filter keeps (filterTextForms.ts): the workbook's own date order, else month-first.
  const workbookTexts = computed(() => (prefersDayFirst(locale.value) ? displayTexts(calculateActive(false, false).data) : texts.value));
  const storedData = computed((): readonly (readonly unknown[])[] => resolvedSheets.value[activeSheetIndex.value]?.data ?? []);
  return { values, spills, texts, workbookTexts, storedData };
}
