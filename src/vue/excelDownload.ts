// The workbook downloaded as an Excel file: each sheet's values typed, formulas Excel reads kept
// with their answers, and each number in the format the card shows it in (xlsxCells.ts).

import * as XLSX from "xlsx";
import type { SpreadsheetSheet } from "../core/types";
import { calculateSheet, normalizeData, type SheetData } from "../engine";
import { calculateWith, type CustomFunctionSet } from "../engine/customFunctions";
import { errorMessage as formatErrorMessage } from "../engine/guards";
import { xlsxCells, type SheetForExport } from "./xlsxCells";

export interface DownloadOptions {
  customFunctions: CustomFunctionSet;
  preferDDMMYYYY: boolean;
}

/** One sheet calculated twice, without and with display formatting, beside what it stores. */
export function sheetForExport(sheet: SheetData, sheets: SheetData[], { customFunctions, preferDDMMYYYY }: DownloadOptions): SheetForExport {
  const calculate = (skipFormatting: boolean) => calculateWith(customFunctions, () => calculateSheet(sheet, sheets, { skipFormatting, preferDDMMYYYY }));
  const raw = calculate(true);
  return { stored: sheet.data, values: raw.data, shown: calculate(false).data, spills: raw.spills ?? [], preferDDMMYYYY };
}

/** `sheets` as a SheetJS workbook ready to write. */
export function workbookForExcel(sheets: SpreadsheetSheet[], options: DownloadOptions): XLSX.WorkBook {
  const workbook = XLSX.utils.book_new();
  const engineSheets: SheetData[] = sheets.map((sheet) => ({ name: sheet.name, data: normalizeData(sheet.data) }));
  engineSheets.forEach((sheet) => {
    const { cells, range } = xlsxCells(sheetForExport(sheet, engineSheets, options));
    XLSX.utils.book_append_sheet(workbook, { ...cells, "!ref": range ?? "A1" }, sheet.name);
  });
  return workbook;
}

/** A file name's stem from `title`: letters and digits kept, lowercased, anything else `_`; "spreadsheet" without one. */
export const fileStem = (title: string | undefined): string => (title ? title.replace(/[^a-z0-9]/gi, "_").toLowerCase() : "spreadsheet");

/** Download `sheets` as an .xlsx file named after `title` (spreadsheet.xlsx without one). */
export function downloadWorkbook(sheets: SpreadsheetSheet[], title: string | undefined, options: DownloadOptions): void {
  if (!sheets || sheets.length === 0) return;
  try {
    XLSX.writeFile(workbookForExcel(sheets, options), `${fileStem(title)}.xlsx`);
  } catch (error) {
    console.error("Failed to download Excel:", error);
    alert(`Failed to download Excel file: ${formatErrorMessage(error, "Unknown error")}`);
  }
}
