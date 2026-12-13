// The text the card shows for each value of a sheet calculated with display formatting, read without the
// card's worksheet: a formatted value is already its text, a number shows in General's display form and a
// logical as TRUE or FALSE. What filters match a row by, in the reply and in the Excel download.

import { calculateSheet, type CalculatedSheet, type SheetData } from "agentcalc/internal/index";
import type { ReadArea } from "agentcalc/internal/spillProbe";
import { calculateWith, type CustomFunctionSet } from "agentcalc/internal/customFunctions";
import { generalDisplayText } from "agentcalc/internal/generalDisplayText";
import { engineSheetsOf } from "./engineSheets";
import type { SpreadsheetSheet } from "./types";

// SheetJS, which draws the card, shows an infinite number as #DIV/0! and NaN as #VALUE!.
const nonFiniteText = (value: number): string => (Number.isNaN(value) ? "#VALUE!" : "#DIV/0!");

const shownText = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (typeof value === "number") return Number.isFinite(value) ? generalDisplayText(value) : nonFiniteText(value);
  return typeof value === "boolean" ? String(value).toUpperCase() : "";
};

/** Each displayed value of `displayed` as the card shows it. */
export const shownTexts = (displayed: readonly (readonly unknown[])[]): string[][] => displayed.map((cells) => cells.map(shownText));

/** The sheet at `index` of `sheets` calculated with the workbook's own functions and settings, with display formatting or without. */
function calculatedSheet(sheets: readonly SpreadsheetSheet[], index: number, functions: CustomFunctionSet, skipFormatting: boolean): CalculatedSheet | null {
  const engineSheets: SheetData[] = engineSheetsOf(sheets);
  const sheet = engineSheets[index];
  return sheet ? calculateWith(functions, () => calculateSheet(sheet, engineSheets, { skipFormatting })) : null;
}

const calculatedData = (sheets: readonly SpreadsheetSheet[], index: number, functions: CustomFunctionSet, skipFormatting: boolean): unknown[][] =>
  calculatedSheet(sheets, index, functions, skipFormatting)?.data ?? [];

/** The areas the sheet at `index` of `sheets` spills into, calculated as `calculatedValues` calculates it. */
export const calculatedSpills = (sheets: readonly SpreadsheetSheet[], index: number, functions: CustomFunctionSet): ReadArea[] =>
  (calculatedSheet(sheets, index, functions, true)?.spills ?? []).map((spill) => spill.area);

/** The texts the card shows for the sheet at `index` of `sheets`, calculated with the workbook's own functions and settings, dates in its own order or else month-first: the form a saved filter keeps. */
export const calculatedShownTexts = (sheets: readonly SpreadsheetSheet[], index: number, functions: CustomFunctionSet): string[][] =>
  shownTexts(calculatedData(sheets, index, functions, false));

/** The values of the sheet at `index` of `sheets` calculated without display formatting: what a filter's condition reads. */
export const calculatedValues = (sheets: readonly SpreadsheetSheet[], index: number, functions: CustomFunctionSet): unknown[][] =>
  calculatedData(sheets, index, functions, true);
