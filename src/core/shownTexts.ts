// The text the card shows for each value of a sheet calculated with display formatting, read without the
// card's worksheet: a formatted value is already its text, a number shows in General's display form and a
// logical as TRUE or FALSE. What filters match a row by, in the reply and in the Excel download.

import { calculateSheet, type SheetData } from "../engine";
import { calculateWith, type CustomFunctionSet } from "../engine/customFunctions";
import { generalDisplayText } from "../engine/generalDisplayText";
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

/** The texts the card shows for the sheet at `index` of `sheets`, calculated with the workbook's own functions and settings, dates in its own order or else month-first: the form a saved filter keeps. */
export function calculatedShownTexts(sheets: readonly SpreadsheetSheet[], index: number, functions: CustomFunctionSet): string[][] {
  const engineSheets: SheetData[] = engineSheetsOf(sheets);
  const sheet = engineSheets[index];
  return sheet ? shownTexts(calculateWith(functions, () => calculateSheet(sheet, engineSheets).data)) : [];
}
