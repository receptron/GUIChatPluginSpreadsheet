// The calculated values as the worksheet the card draws, so the table, copy and find all read the
// same text. A number shows in General's display form, as a standard-width Excel column shows it:
// SheetJS's own General cuts an 11-digit number's fraction off where Excel rounds it.

import * as XLSX from "xlsx";
import { generalDisplayText } from "agentcalc/internal/generalDisplayText";

const isSheetCell = (key: string): boolean => !key.startsWith("!");

/** `sheet` with each finite number cell given its General display text; other cells are left as SheetJS made them. */
function withGeneralText(sheet: XLSX.WorkSheet): XLSX.WorkSheet {
  Object.keys(sheet)
    .filter(isSheetCell)
    .forEach((key) => {
      const cell: XLSX.CellObject | undefined = sheet[key];
      if (cell?.t === "n" && typeof cell.v === "number" && Number.isFinite(cell.v)) cell.w = generalDisplayText(cell.v);
    });
  return sheet;
}

/** The worksheet the card draws from `calculated`. */
export const shownWorksheet = (calculated: readonly (readonly unknown[])[]): XLSX.WorkSheet =>
  withGeneralText(XLSX.utils.aoa_to_sheet(calculated.map((cells) => [...cells])));
