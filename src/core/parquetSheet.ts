// A Parquet file's columns and rows as a sheet's data: row 1 the column names, then a row per record, cut to the
// rows that fit the import limits, as a JSON import is. Pure.

import { keptRowCount, type ImportLimits } from "./importCellBudget";
import type { ParquetColumn } from "./parquetColumns";
import { parquetCell, textCell } from "./parquetValues";
import type { SpreadsheetCell } from "./types";

/** How many records a sheet takes from a file of `totalRows` and `columns` columns within `limits`, its header row
 *  counted. Throws when the header alone is past the cell limit. */
export function keptParquetRows(totalRows: number, columns: number, limits: ImportLimits): number {
  if (columns > limits.cells) throw new Error(`the file has ${columns} columns; a sheet takes at most ${limits.cells} cells from Parquet`);
  const width = Math.max(1, columns);
  return Math.max(0, Math.min(totalRows, keptRowCount(Math.floor(limits.cells / width), limits) - 1));
}

/** The rows read (each a value per column, in the columns' order) as a sheet's data under the column names. */
export function parquetSheetData(columns: readonly ParquetColumn[], rows: readonly (readonly unknown[])[]): (SpreadsheetCell | null)[][] {
  const header = columns.map((column) => textCell(column.name));
  return [header, ...rows.map((row) => columns.map((column, at) => parquetCell(row[at], column.read)))];
}
