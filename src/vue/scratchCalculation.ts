// The workbook as the engine reads it and a calculation of one more sheet among it, with the workbook's
// own functions and the locale's date order: what conditional formats and data validation answer their
// formulas with on the card.

import type { SheetCalculation } from "../core/ruleTests";
import type { SpreadsheetSheet } from "../core/types";
import { calculateSheet, normalizeData, prefersDayFirst, type SheetData } from "../engine";
import { calculateWith, type CustomFunctionSet } from "../engine/customFunctions";

export function scratchCalculation(
  resolved: readonly SpreadsheetSheet[],
  functions: CustomFunctionSet,
  locale: string,
): { sheets: SheetData[]; calculate: SheetCalculation } {
  const sheets: SheetData[] = resolved.map((each) => ({ name: each.name, data: normalizeData(each.data) }));
  const options = { skipFormatting: true, preferDDMMYYYY: prefersDayFirst(locale) };
  const calculate: SheetCalculation = (scratch, all) => calculateWith(functions, () => calculateSheet(scratch, all, options)).data;
  return { sheets, calculate };
}
