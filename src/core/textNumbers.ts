// Cells holding a number written as text (`"42"`, `"1,200"`), for the reply to whoever made them. The
// engine keeps them as text, as Excel does, so SUM and AVERAGE skip them and a total comes out short
// with no error anywhere; Excel marks them with a green triangle, which an agent never sees.

import { parseNumericString } from "../engine/numericCoercion";
import { indexToColumn } from "../engine/parser";
import { ERROR_SAMPLES } from "./calculationErrors";
import { cut } from "./explainText";
import { formulaIn } from "./workbookCells";
import { storedValue } from "../engine/bareCells";
import type { SpreadsheetSheet } from "./types";

// `007`, `01234`: a code with a leading zero is text on purpose, a zip code or an ID.
const LEADING_ZERO_CODE = /^\s*[-+]?\$?0\d/;
// The Text format: the cell was set to hold text, whatever it spells.
const TEXT_FORMAT = "@";

const formatOf = (cell: unknown): unknown => (typeof cell === "object" && cell !== null && "f" in cell ? cell.f : undefined);

export interface TextNumbers {
  count: number;
  /** `S!B2 "1,200"` */
  samples: string[];
}

/** Whether a written cell is text that reads as a number: not a formula, not a leading-zero code,
 *  not a cell in the Text format. */
export function isTextNumber(cell: unknown): boolean {
  const value = storedValue(cell);
  if (typeof value !== "string" || formulaIn(cell) !== null || formatOf(cell) === TEXT_FORMAT) return false;
  return parseNumericString(value) !== null && !LEADING_ZERO_CODE.test(value);
}

const describe = (sheet: string, row: number, col: number, value: unknown): string => `${sheet}!${indexToColumn(col)}${row + 1} "${cut(String(value))}"`;

/** Every cell of the workbook that holds a number written as text, sheet by sheet in reading order. */
export function textNumbers(sheets: SpreadsheetSheet[]): TextNumbers {
  const found = sheets.flatMap((sheet) =>
    Array.from(sheet.data, (row, rowIndex) =>
      Array.from(Array.isArray(row) ? row : [], (cell, colIndex) =>
        isTextNumber(cell) ? [describe(sheet.name, rowIndex, colIndex, storedValue(cell))] : [],
      ).flat(),
    ).flat(),
  );
  return { count: found.length, samples: found.slice(0, ERROR_SAMPLES) };
}

/** The reply's sentence about them, or "" when there are none. */
export function textNumbersNote({ count, samples }: TextNumbers): string {
  if (count === 0) return "";
  const more = count > samples.length ? `, and ${count - samples.length} more` : "";
  return ` ${count} cell(s) hold a number written as text, which SUM, AVERAGE and other totals skip; write each as a number (without quotes) if it is meant as one: ${samples.join("; ")}${more}.`;
}
