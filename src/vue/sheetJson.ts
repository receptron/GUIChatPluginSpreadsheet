// A calculated sheet as the table a JSON export writes: row 1's values as the keys, each row below one record of its
// values as data (a number, a logical value, text, null for a blank, an error as its code), and a cell shown as a date
// as its milliseconds since 1970, as pandas `to_json` writes a date by default. Formulas give their values.

import * as XLSX from "xlsx";
import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import { indexToColumn } from "agentcalc/internal/parser";
import type { CellValue } from "agentcalc/internal/types";
import { cutText } from "../core/cutText";
import { jsonRecordsText, type JsonExportTable, type JsonExportValue } from "../core/jsonExport";
import type { SpreadsheetSheet } from "../core/types";
import { exportedSheetAt } from "./csvDownload";
import { csvValueText } from "./sheetCsv";
import type { DownloadOptions } from "./excelDownload";
import { xlsxCells, type SheetForExport } from "./xlsxCells";

const MS_PER_DAY = 86_400_000;

const isDateFormat = (format: string | undefined): boolean => format !== undefined && XLSX.SSF.is_date(format);

/** Milliseconds since 1970 of serial `serial`: its day as Excel reads it (1900's 29 February is 1 March), its time to the millisecond. */
export function epochMilliseconds(serial: number): number {
  const day = Math.floor(serial);
  const date = XLSX.SSF.parse_date_code(day);
  return Date.UTC(date.y, date.m - 1, date.d) + Math.round((serial - day) * MS_PER_DAY);
}

/** A calculated value as the export writes it; `format` is the number format its cell shows in, if any. */
export function jsonExportValue(value: CellValue | null | undefined, format: string | undefined): JsonExportValue {
  if (isSpreadsheetErrorValue(value)) return value.code;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return value === "" ? null : value;
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return isDateFormat(format) && value >= 0 ? epochMilliseconds(value) : value;
}

/** Row 1's name for column `column`: text as written, anything else as a CSV writes it; throws when it is blank. */
function keyOf(value: CellValue | null | undefined, format: string | undefined, column: number): string {
  const key = typeof value === "string" ? value : csvValueText(value, format);
  if (key === "") throw new Error(`row 1 has no name for column ${indexToColumn(column)}; a JSON export takes row 1's values as the keys of its records`);
  return key;
}

/** `sheet` as the keys of row 1 and the records below it, as far as its values and spills reach; throws for a blank or repeated key. */
export function jsonExportTable(sheet: SheetForExport): JsonExportTable {
  const { cells, range } = xlsxCells(sheet);
  if (range === null) return { keys: [], rows: [] };
  const { e: end } = XLSX.utils.decode_range(range);
  const formatAt = (row: number, column: number): string | undefined => cells[XLSX.utils.encode_cell({ r: row, c: column })]?.z;
  const columns = Array.from({ length: end.c + 1 }, (_, column) => column);
  const keys = columns.map((column) => keyOf(sheet.values[0]?.[column], formatAt(0, column), column));
  const seen = new Set<string>();
  const repeated = keys.find((key) => seen.has(key) || !seen.add(key));
  if (repeated !== undefined) throw new Error(`row 1 names "${cutText(repeated)}" for more than one column; the keys of a JSON record must differ`);
  const rows = Array.from({ length: end.r }, (_, index) =>
    columns.map((column) => jsonExportValue(sheet.values[index + 1]?.[column], formatAt(index + 1, column))),
  );
  return { keys, rows };
}

/** The text of a JSON (or with `lines`, JSON Lines) file of sheet `index` of `sheets`; null when there is no such sheet. */
export function jsonFileText(sheets: SpreadsheetSheet[], index: number, options: DownloadOptions, lines: boolean): string | null {
  const exported = exportedSheetAt(sheets, index, options);
  return exported === null ? null : jsonRecordsText(jsonExportTable(exported.sheet), lines);
}
