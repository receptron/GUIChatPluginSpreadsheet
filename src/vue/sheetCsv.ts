// A calculated sheet as the texts of a CSV: each cell's value as data, not as the card dresses it, so
// another tool (or this one) reads back the same value; a number shown as a date is written as an ISO
// date, which reads back as that date. Pure: the download hands over the sheet as written and calculated.

import * as XLSX from "xlsx";
import { isSpreadsheetErrorValue } from "../engine/spreadsheet-errors";
import type { CellValue } from "../engine/types";
import { isRecord } from "../engine/guards";
import { xlsxCells, type SheetForExport } from "./xlsxCells";

const DATE_TEXT = "yyyy-mm-dd";
const TIME_TEXT = "hh:mm:ss";

/** A serial shown as a date or time, as ISO text holding all of it (the date, the time, or both), whatever part the
 *  format shows: a CSV carries the value, so a time behind a date-only format is kept and reads back the same. */
function dateText(serial: number): string {
  if (Number.isInteger(serial)) return XLSX.SSF.format(DATE_TEXT, serial);
  return XLSX.SSF.format(serial < 1 ? TIME_TEXT : `${DATE_TEXT} ${TIME_TEXT}`, serial);
}

/** A calculated value's text; `format` is the number format the cell shows in, if any. */
export function csvValueText(value: CellValue | undefined, format: string | undefined): string {
  if (isSpreadsheetErrorValue(value)) return value.code;
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "string") return value;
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
