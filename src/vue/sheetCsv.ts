// A calculated sheet as the texts of a CSV: each cell's value as data, not as the card dresses it, so
// another tool (or this one) reads back the same value; a whole date is written as an ISO date, which
// reads back as that date. Pure: the download hands over the sheet as written and calculated.

import * as XLSX from "xlsx";
import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import type { CellValue } from "agentcalc/internal/types";
import { isRecord } from "agentcalc/internal/guards";
import { dateSerialFromText } from "agentcalc/internal/dateText";
import { xlsxCells, type SheetForExport } from "./xlsxCells";
import { guardedCsvText } from "../core/csvGuard";

const DATE_TEXT = "yyyy-mm-dd";

/** A serial shown as a date, as the ISO date the engine reads back as that same serial; a serial with a time
 *  part (which the engine keeps as text when read back) or one ISO cannot write exactly stays the number. */
function dateText(serial: number): string {
  const iso = Number.isInteger(serial) ? XLSX.SSF.format(DATE_TEXT, serial) : null;
  return iso !== null && dateSerialFromText(iso) === serial ? iso : String(serial);
}

/** A calculated value's text; `format` is the number format the cell shows in, if any. Text a spreadsheet would
 *  run as a formula is guarded with an apostrophe; numbers (`-5`) are never touched. */
export function csvValueText(value: CellValue | null | undefined, format: string | undefined): string {
  if (isSpreadsheetErrorValue(value)) return value.code;
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "string") return guardedCsvText(value);
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  return format !== undefined && XLSX.SSF.is_date(format) ? dateText(value) : String(value);
}

/** The formula a stored cell holds, or null. */
function formulaOf(stored: unknown): string | null {
  const source = isRecord(stored) ? stored["v"] : stored;
  return typeof source === "string" && source.startsWith("=") ? source : null;
}

/** The sheet as rectangular rows of texts, as far as its values and spills reach; `withFormulas` writes a
 *  formula cell's formula in place of its value. */
export function csvRows(sheet: SheetForExport, withFormulas: boolean): string[][] {
  const { cells, range } = xlsxCells(sheet);
  if (range === null) return [];
  const { e: end } = XLSX.utils.decode_range(range);
  return Array.from({ length: end.r + 1 }, (_, row) =>
    Array.from({ length: end.c + 1 }, (__, col) => {
      const formula = withFormulas ? formulaOf(sheet.stored[row]?.[col]) : null;
      return formula ?? csvValueText(sheet.values[row]?.[col], cells[XLSX.utils.encode_cell({ r: row, c: col })]?.z);
    }),
  );
}
