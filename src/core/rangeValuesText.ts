// How a reply writes a calculated range: its rows as JSON, as Google Sheets' values.get gives them,
// trailing blank rows and columns left out, and only so many cells a range. Pure.

import { indexToColumn } from "agentcalc/internal/parser";
import { cutText } from "./cutText";
import type { RangeCell } from "./rangeValues";

/** How many cells of one range a reply shows; a larger range shows its first rows and names the rest. */
export const VALUES_CELLS = 200;

/** Where a range starts, and the sheet prefix it was written with (`Data!`, `'Q1 Data'!`, or none). */
export interface RangeOrigin {
  prefix: string;
  top: number;
  left: number;
}

const isBlankRow = (row: readonly RangeCell[]): boolean => row.every((cell) => cell === null);

/** The rows up to the last that holds a value, each cut after the last column that holds one in any row. */
export function trimmedRows(rows: readonly (readonly RangeCell[])[]): RangeCell[][] {
  const height = rows.findLastIndex((row) => !isBlankRow(row)) + 1;
  const kept = rows.slice(0, height);
  const width = kept.reduce((widest, row) => Math.max(widest, row.findLastIndex((cell) => cell !== null) + 1), 0);
  return kept.map((row) => row.slice(0, width));
}

/** `B2`, `Data!B2:C5`: the area `height` by `width` from the origin. */
export function originArea({ prefix, top, left }: RangeOrigin, height: number, width: number): string {
  const first = `${prefix}${indexToColumn(left)}${top + 1}`;
  return height === 1 && width === 1 ? first : `${first}:${indexToColumn(left + width - 1)}${top + height}`;
}

const cellJson = (cell: RangeCell): string => JSON.stringify(typeof cell === "string" ? cutText(cell) : cell);

const rowsJson = (rows: readonly (readonly RangeCell[])[]): string => `[${rows.map((row) => `[${row.map(cellJson).join(",")}]`).join(",")}]`;

/** The rows and columns shown of a `height` by `width` range: as many whole rows as VALUES_CELLS holds, at least one. */
export function shownSize(height: number, width: number): { rows: number; cols: number } {
  const cols = Math.min(width, VALUES_CELLS);
  return { rows: Math.min(height, Math.max(1, Math.floor(VALUES_CELLS / cols))), cols };
}

/** One range's line: `Dash!A1:B3 = [["E",40],["N",40],["W",70]]`, or `… is blank`, or its first rows and its size. */
export function rangeValuesLine(written: string, origin: RangeOrigin, rows: readonly (readonly RangeCell[])[]): string {
  const trimmed = trimmedRows(rows);
  const [height, width] = [trimmed.length, trimmed[0]?.length ?? 0];
  if (height === 0) return `${cutText(written)} is blank.`;
  const shown = shownSize(height, width);
  const json = rowsJson(trimmed.slice(0, shown.rows).map((row) => row.slice(0, shown.cols)));
  const whole = originArea(origin, height, width);
  if (shown.rows === height && shown.cols === width) return `${whole} = ${json}`;
  return `${whole} holds ${height} rows of ${width} columns, more than the ${VALUES_CELLS} cells a range shows; ${originArea(origin, shown.rows, shown.cols)} = ${json}`;
}
