// How an explanation writes values, cells and ranges for an agent to read: text in quotes so a
// stray space shows, every quote cut short, a range as its size, its kinds of cells and first values.

import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import { indexToColumn } from "agentcalc/internal/parser";
import type { CellArea } from "./errorOrigins";
import { cutText } from "./cutText";

/** A range or a table shows this many of its values, in reading order. */
export const EXPLAIN_RANGE_VALUES = 5;

const UNQUOTED_NAME = /^[\p{L}_][\p{L}\p{N}_.]*$/u;

/** Text, and a formula, quoted up to QUOTE_CHARACTER_LIMIT characters. */
export const cut = (text: string): string => cutText(text);

/** One calculated value as an agent reads it: `12`, `"Widget "`, `TRUE`, `#N/A`. */
export function valueText(value: unknown): string {
  if (isSpreadsheetErrorValue(value)) return value.code;
  if (typeof value === "string") return `"${cut(value).replace(/"/g, '""')}"`;
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "number") return String(value);
  return '""';
}

/** `A1`, `Data!B2`, `'Q1 Data'!C3`: the sheet named only when it is not the cell's own. */
export function cellName(sheet: string, row: number, col: number, ownSheet: string): string {
  return `${sheetPrefix(sheet, ownSheet)}${indexToColumn(col)}${row + 1}`;
}

function sheetPrefix(sheet: string, ownSheet: string): string {
  if (sheet === ownSheet) return "";
  const shown = cutText(sheet);
  return UNQUOTED_NAME.test(shown) ? `${shown}!` : `'${shown.replace(/'/g, "''")}'!`;
}

export function areaName(area: CellArea, ownSheet: string): string {
  const first = cellName(area.sheet, area.top, area.left, ownSheet);
  const single = area.top === area.bottom && area.left === area.right;
  return single ? first : `${first}:${indexToColumn(area.right)}${area.bottom + 1}`;
}

export type Kind = "number" | "text" | "logical" | "error" | "blank";
const KIND_ORDER: Kind[] = ["number", "text", "logical", "error", "blank"];

/** What kind of cell a range holds at one place. A blank is a cell with nothing written in it. */
export function kindOf(value: unknown, isBlank: boolean): Kind {
  if (isBlank) return "blank";
  if (isSpreadsheetErrorValue(value)) return "error";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "logical";
  return "text";
}

/** `3 number, 1 blank`: how many of each kind, in a fixed order, the kinds there are none of left out;
 *  `moreBlanks` more blanks counted without a place each, for a range past its sheet's data. */
export function kindCounts(kinds: Kind[], moreBlanks = 0): string {
  const extra = (kind: Kind): number => (kind === "blank" ? moreBlanks : 0);
  return KIND_ORDER.map((kind) => ({ kind, count: kinds.filter((each) => each === kind).length + extra(kind) }))
    .filter(({ count }) => count > 0)
    .map(({ kind, count }) => `${count} ${kind}`)
    .join(", ");
}

/** The first values of a list, with `…` when there are more. */
export function firstValues(values: unknown[]): string {
  const shown = values.slice(0, EXPLAIN_RANGE_VALUES).map(valueText);
  return values.length > EXPLAIN_RANGE_VALUES ? `${shown.join(", ")}, …` : shown.join(", ");
}

/** A table's value: `a 3×2 table: 1, 2, 3, …`, read along each row. Only the rows that hold the
 *  values shown (and one more, to know there are more) are read, whatever the table's size. */
export function tableText(rows: unknown[][]): string {
  const width = rows.reduce((widest, row) => Math.max(widest, row.length), 0);
  const shownAndOneMore = EXPLAIN_RANGE_VALUES + 1;
  const leading = rows.slice(0, shownAndOneMore).flat().slice(0, shownAndOneMore);
  return `a ${rows.length}×${width} table: ${firstValues(leading)}`;
}
