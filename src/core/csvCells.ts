// CSV fields as cells: each field the value a cell typed with that text holds, keeping what a
// conversion would lose (`007`, a 20-digit ID) as text. Pure.

import { unguardedCsvText } from "./csvGuard";
import { isCodeText } from "agentcalc/internal/codeText";
import { parseNumericString } from "agentcalc/internal/numericCoercion";
import { DEFAULT_CSV_NUMBER_FORMAT, isDefaultNumberFormat, plainNumberText, type CsvNumberFormat } from "./csvNumbers";
import type { SpreadsheetCell, SpreadsheetCellValue } from "./types";
import { keptRowCount, type ImportLimits } from "./importCellBudget";

// A number written plainly, as the cell editor reads one (`-1.5`, `.5`, `2e3`).
const PLAIN_NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;
const LOGICAL = /^(?:true|false)$/i;

/** The number a field writes, read exactly as JavaScript and pandas read it, or null when it is not a
 *  plain number or is one whose text says it is a code. */
function exactNumberOf(text: string): number | null {
  if (!PLAIN_NUMBER.test(text) || isCodeText(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

const formulaOfText = (text: string): string => `="${text.replaceAll('"', '""')}"`;

/** A cell value that calculates to `text` itself: a stored text starting with `=` would be read as a
 *  formula, so it is written as the formula giving that text. */
const textCellValue = (text: string): string => (text.startsWith("=") ? formulaOfText(text) : text);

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

/** How a CSV's fields read: its number format, the fields that mark a missing value, and whether its
 *  first row is a header whose fields stay text. */
export interface CsvReading {
  format: CsvNumberFormat;
  naValues: ReadonlySet<string>;
  header: boolean;
}

export const DEFAULT_CSV_READING: CsvReading = { format: DEFAULT_CSV_NUMBER_FORMAT, naValues: new Set(), header: false };

/** Whether a stored text cell would calculate to a number rather than to its text. */
const readsAsNumber = (text: string): boolean => !isCodeText(text) && parseNumericString(text) !== null;

/** A cell value calculating to `text` itself, whatever it holds: null for empty text. */
export function exactTextValue(text: string): SpreadsheetCellValue | null {
  if (text === "") return null;
  return readsAsNumber(text) ? formulaOfText(text) : textCellValue(text);
}

/** The value of a field that stays text (a header's): null for an empty field, else a cell calculating to its text. */
export const csvTextValue = (field: string): SpreadsheetCellValue | null => exactTextValue(unguardedCsvText(field) ?? field);

// A decimal or group mark: a field holding one that the format does not read as a number is no number.
const NUMBER_MARK = /[.,]/;

/** A field's value in a number format other than the default: a number it writes in that format, text
 *  where the default would have read a number from its marks (`1.5` under a decimal comma), else as by default. */
function formattedFieldValue(field: string, format: CsvNumberFormat): SpreadsheetCellValue | null {
  if (unguardedCsvText(field) !== null) return csvFieldValue(field);
  const plain = plainNumberText(field.trim(), format);
  const number = plain === null ? null : exactNumberOf(plain);
  if (number !== null) return number;
  return NUMBER_MARK.test(field) && readsAsNumber(field) ? csvTextValue(field) : csvFieldValue(field);
}

/** A data field's value as `reading` reads it: null for a missing-value marker. */
export function csvReadValue(field: string, reading: CsvReading): SpreadsheetCellValue | null {
  if (reading.naValues.has(field)) return null;
  return isDefaultNumberFormat(reading.format) ? csvFieldValue(field) : formattedFieldValue(field, reading.format);
}

export interface CsvSheetData {
  data: (SpreadsheetCell | null)[][];
  /** Rows the CSV has, and rows loaded: fewer when the limits cut it short. */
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

const asCell = (value: SpreadsheetCellValue | null): SpreadsheetCell | null => (value === null ? null : { v: value });

/** The rows as a sheet's data, cut to the leading rows within `limits`. An empty CSV is one empty row. */
export function csvSheetData(rows: readonly (readonly string[])[], limits: ImportLimits, reading: CsvReading = DEFAULT_CSV_READING): CsvSheetData {
  const keptRows = keptRowCount(rowsWithin(rows, limits.cells), limits);
  const data = rows
    .slice(0, keptRows)
    .map((row, index) => row.map((field) => asCell(reading.header && index === 0 ? csvTextValue(field) : csvReadValue(field, reading))));
  return { data: data.length === 0 ? [[]] : data, totalRows: rows.length, keptRows };
}
