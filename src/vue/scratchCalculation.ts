// The workbook as the engine reads it and a calculation of one more sheet among it, with the workbook's
// own functions and the locale's date order: what conditional formats and data validation answer their
// formulas with on the card.

import type { SheetCalculation } from "../core/ruleTests";
import type { SpreadsheetSheet } from "../core/types";
import { engineSheetsOf } from "../core/engineSheets";
import { calculateSheet, prefersDayFirst, type SheetData } from "agentcalc/internal/index";
import { calculateWith, type CustomFunctionSet } from "agentcalc/internal/customFunctions";

export function scratchCalculation(
  resolved: readonly SpreadsheetSheet[],
  functions: CustomFunctionSet,
  locale: string,
): { sheets: SheetData[]; calculate: SheetCalculation } {
  const sheets: SheetData[] = engineSheetsOf(resolved);
  const options = { skipFormatting: true, preferDDMMYYYY: prefersDayFirst(locale) };
  const calculate: SheetCalculation = (scratch, all) => calculateWith(functions, () => calculateSheet(scratch, all, options)).data;
  return { sheets, calculate };
}
