// What the shown sheet's conditional formats draw on each cell (conditionalLooks.ts), its formula rules
// answered by the engine with the workbook's own functions (ruleTests.ts). A sheet without rules reads
// no values and calculates nothing more.

import { computed, type Ref } from "vue";
import { readConditionalFormats } from "../core/conditionalFormat";
import { conditionalLooks, extentOf, type RuleLook } from "../core/conditionalLooks";
import { ruleTests, type SheetCalculation } from "../core/ruleTests";
import type { SpreadsheetSheet } from "../core/types";
import { calculateSheet, normalizeData, prefersDayFirst, type SheetData } from "../engine";
import { calculateWith } from "../engine/customFunctions";
import type { useCustomFunctions } from "./useCustomFunctions";

export interface ConditionalLookSources {
  resolvedSheets: Ref<SpreadsheetSheet[]>;
  activeSheetIndex: Ref<number>;
  customFunctions: ReturnType<typeof useCustomFunctions>;
  locale: Ref<string>;
  values: Ref<unknown[][]>;
}

const NO_LOOKS: ReadonlyMap<string, RuleLook> = new Map();

export function useConditionalLooks({ resolvedSheets, activeSheetIndex, customFunctions, locale, values }: ConditionalLookSources) {
  return computed((): ReadonlyMap<string, RuleLook> => {
    const sheet = resolvedSheets.value[activeSheetIndex.value];
    if (sheet?.conditionalFormats === undefined) return NO_LOOKS;
    const sheetValues = values.value;
    const { formats } = readConditionalFormats(sheet.conditionalFormats, sheetValues.length);
    if (formats.length === 0) return NO_LOOKS;
    const sheets: SheetData[] = resolvedSheets.value.map((each) => ({ name: each.name, data: normalizeData(each.data) }));
    const options = { skipFormatting: true, preferDDMMYYYY: prefersDayFirst(locale.value) };
    const calculate: SheetCalculation = (scratch, all) => calculateWith(customFunctions.value, () => calculateSheet(scratch, all, options)).data;
    const holds = ruleTests(formats, { sheetName: sheet.name, sheets, extent: extentOf(sheetValues) }, calculate);
    return conditionalLooks(formats, { values: sheetValues, holds });
  });
}
