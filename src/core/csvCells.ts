// CSV fields as cells: each field the value a cell typed with that text holds, keeping what a
// conversion would lose (`007`, a 20-digit ID) as text. Pure.

import { unguardedCsvText } from "./csvGuard";
import type { SpreadsheetCell, SpreadsheetCellValue } from "./types";

// A number written plainly, as the cell editor reads one (`-1.5`, `.5`, `2e3`).
const PLAIN_NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;
// `007`, `-01.5`: a code with a leading zero, text on purpose (a zip code, an ID).
const LEADING_ZERO = /^[-+]?0\d/;
const WHOLE_NUMBER = /^[-+]?(\d+)$/;
const LOGICAL = /^(?:true|false)$/i;

/** Whether reading `text` as a number would change its digits: a whole number past what a number holds exactly (an ID). */
function losesDigits(text: string): boolean {
  const digits = WHOLE_NUMBER.exec(text)?.[1];
  return digits !== undefined && String(Number(digits)) !== digits;
}

/** The number a field writes, read exactly as JavaScript and pandas read it, or null when it is not a
 *  plain number or is one whose text says it is a code. */
function exactNumberOf(text: string): number | null {
  if (!PLAIN_NUMBER.test(text) || LEADING_ZERO.test(text) || losesDigits(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** A cell value that calculates to `text` itself: a stored text starting with `=` would be read as a
 *  formula, so it is written as the formula giving that text. */
const textCellValue = (text: string): string => (text.startsWith("=") ? `="${text.replaceAll('"', '""')}"` : text);

/** The value a field holds as a cell: an apostrophe-guarded field (as the export writes text that would
 *  read as a formula) is the text after the apostrophe; otherwise null for an empty field, a number, a logical, or the field's text,
 *  which the engine reads as a formula when it starts with `=` (as Excel opens a CSV) and as a date when it writes one. */
export function csvFieldValue(field: string): SpreadsheetCellValue | null {
  if (field === "") return null;
  const guarded = unguardedCsvText(field);
  if (guarded !== null) return textCellValue(guarded);
  const trimmed = field.trim();
  if (LOGICAL.test(trimmed)) return trimmed.toUpperCase() === "TRUE";
  return exactNumberOf(trimmed) ?? field;
}

export interface CsvSheetData {
  data: (SpreadsheetCell | null)[][];
  /** Rows the CSV has, and rows loaded: fewer when the cell limit cut it short. */
  totalRows: number;
  keptRows: number;
}

/** How many leading rows fit in `maxCells` cells. */
function rowsWithin(rows: readonly (readonly string[])[], maxCells: number): number {
  const cellsThrough = rows.reduce<number[]>((sums, row) => {
    sums.push((sums.at(-1) ?? 0) + row.length);
    return sums;
  }, []);
  const firstOver = cellsThrough.findIndex((cells) => cells > maxCells);
  return firstOver < 0 ? rows.length : firstOver;
}

/** The rows as a sheet's data, cut to the rows that fit in `maxCells` cells. An empty CSV is one empty row. */
export function csvSheetData(rows: readonly (readonly string[])[], maxCells: number): CsvSheetData {
  const keptRows = rowsWithin(rows, maxCells);
  const data = rows.slice(0, keptRows).map((row) =>
    row.map((field) => {
      const value = csvFieldValue(field);
      return value === null ? null : { v: value };
    }),
  );
  return { data: data.length === 0 ? [[]] : data, totalRows: rows.length, keptRows };
}
