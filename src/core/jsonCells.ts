// Normalized JSON records as a sheet's cells: row 1 the column names, then a row per record. A text stays text (a
// JSON "007" or "15" is the text pandas keeps), a list or an object past the last level flattened is its JSON text,
// and a missing key or null is a blank cell, as pandas gives NaN. Cut to the rows that fit the cell limit. Pure.

import { exactTextValue } from "./csvCells";
import type { NormalizedTable } from "./jsonNormalize";
import { jsonText, type JsonValue } from "./orderedJson";
import type { SpreadsheetCell, SpreadsheetCellValue } from "./types";

/** The value one JSON value holds as a cell. */
export function jsonCellValue(value: JsonValue | undefined): SpreadsheetCellValue | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "number" || typeof value === "boolean") return value;
  return exactTextValue(typeof value === "string" ? value : jsonText(value));
}

const asCell = (value: SpreadsheetCellValue | null): SpreadsheetCell | null => (value === null ? null : { v: value });

export interface JsonSheetData {
  data: (SpreadsheetCell | null)[][];
  /** Records the JSON holds, and records loaded: fewer when the cell limit cut it short. */
  totalRecords: number;
  keptRecords: number;
  /** Whether a loaded value is a list or an object, written as its JSON text. */
  hasJsonText: boolean;
}

const isJsonText = (value: JsonValue | undefined): boolean => typeof value === "object" && value !== null;

/** `table` as a sheet's data within `maxCells` cells, its header row counted and each row as at least one cell, so
 *  rows are bounded too; no records is the header alone. Throws when the header alone is past the limit. */
export function jsonSheetData(table: NormalizedTable, maxCells: number): JsonSheetData {
  if (table.columns.length > maxCells) throw new Error(`the records give ${table.columns.length} columns; a sheet takes at most ${maxCells} cells from JSON`);
  const width = Math.max(1, table.columns.length);
  const keptRecords = Math.max(0, Math.min(table.rows.length, Math.floor(maxCells / width) - 1));
  const rows = table.rows.slice(0, keptRecords);
  const header = table.columns.map((column) => asCell(exactTextValue(column)));
  return {
    data: [header, ...rows.map((row) => row.map((value) => asCell(jsonCellValue(value))))],
    totalRecords: table.rows.length,
    keptRecords,
    hasJsonText: rows.some((row) => row.some(isJsonText)),
  };
}
