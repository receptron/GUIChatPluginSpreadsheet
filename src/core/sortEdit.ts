// The rows of a range sorted in place, as Excel's Data → Sort does: by each key column in turn, ties kept in their
// order, compared as SORTBY compares (the engine's own sortTableBy: numbers, text, logical values, errors, a blank
// cell last either way). Each row's cells move whole, a formula copied as Excel writes it after a sort (its relative
// references move with the row, `$` parts stay), and the notes on them go along. Rows are 0-based. Pure.

import { sortTableBy, type ByArray } from "agentcalc/internal/functions/array-functions-math";
import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import type { CellValue } from "agentcalc/internal/types";
import { copiedCell, effectiveWrites, type CellWrite } from "../vue/cellBlocks";
import { readNoteCell } from "./cellNotes";
import type { CellBlock } from "./cellBlocks";
import type { CellStyle } from "./cellStyle";
import { colourRank, orderRank, type SortRank } from "./sortRank";
import type { StorableCell } from "./types";

/** Excel's Sort dialog takes at most this many levels. */
export const SORT_KEYS_LIMIT = 64;

const ASCENDING = 1;
const DESCENDING = -1;

/** One sort level: a column of the sheet (0-based), its direction, and a custom order or colour it ranks by
 *  before (an order) or instead of (a colour) the values (sortRank.ts). */
export interface SortKey {
  column: number;
  descending: boolean;
  rank?: SortRank;
}

/** The range's rows read for sorting: a key cell's calculated value, whether it is blank (nothing stored), and
 *  its own style. */
export interface SortReading {
  valueAt: (row: number, col: number) => unknown;
  blankAt: (row: number, col: number) => boolean;
  styleAt: (row: number, col: number) => CellStyle | null;
}

/** A calculated value as the engine compares it; nothing calculated is an empty text. */
const keyValue = (value: unknown): CellValue => {
  if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") return value;
  return isSpreadsheetErrorValue(value) ? value : "";
};

const rowsOf = (range: CellBlock): number[] => Array.from({ length: range.bottom - range.top + 1 }, (_, offset) => range.top + offset);

/** The SORTBY levels one key sorts `rows` by: its values; a custom order's rank, blanks last, then its values;
 *  or only a colour's rank, which reads a blank cell's style like any other. */
function levelsOf({ column, descending, rank }: SortKey, rows: readonly number[], reading: SortReading): ByArray[] {
  if (rank !== undefined && !("order" in rank)) {
    const rankOf = colourRank(rank, descending);
    return [{ table: rows.map((row) => [rankOf(reading.styleAt(row, column))]), order: ASCENDING }];
  }
  const values = rows.map((row) => keyValue(reading.valueAt(row, column)));
  const blankRows = rows.map((row) => [reading.blankAt(row, column)]);
  const valueLevel = { table: values.map((value) => [value]), blankRows, order: descending ? DESCENDING : ASCENDING };
  if (rank === undefined) return [valueLevel];
  const rankOf = orderRank(rank.order, descending);
  return [{ table: values.map((value) => [rankOf(value)]), blankRows, order: ASCENDING }, valueLevel];
}

/** The sheet rows of `range` in their sorted order: position i holds the row that lands at `range.top + i`. */
export function sortedOrder(range: CellBlock, keys: readonly SortKey[], reading: SortReading): number[] {
  const rows = rowsOf(range);
  const byArrays = keys.flatMap((key) => levelsOf(key, rows, reading));
  const sorted = sortTableBy(
    rows.map((row) => [row]),
    byArrays,
  );
  return Array.isArray(sorted) ? sorted.map((entry, index) => (typeof entry[0] === "number" ? entry[0] : (rows[index] ?? range.top))) : rows;
}

/** Why `keys` cannot sort `range`, or null: one to Excel's limit, each a column of the range. */
export function sortKeysProblem(range: CellBlock, keys: readonly SortKey[]): string | null {
  if (keys.length === 0) return '"by" names no column to sort by';
  if (keys.length > SORT_KEYS_LIMIT) return `"by" names ${keys.length} columns, more than the ${SORT_KEYS_LIMIT} Excel sorts by`;
  const outside = keys.find(({ column }) => column < range.left || column > range.right);
  return outside === undefined ? null : `"by" names a column outside the range, which sorts only its own columns`;
}

/** The writes moving each row of `range` to its sorted place; a row that stays, or an empty cell copied where nothing is
 *  stored, writes nothing. */
export function sortedWrites(data: readonly (readonly StorableCell[])[], range: CellBlock, order: readonly number[]): CellWrite[] {
  const columns = Array.from({ length: range.right - range.left + 1 }, (_, offset) => range.left + offset);
  const writes = order.flatMap((source, index) => {
    const row = range.top + index;
    if (source === row) return [];
    return columns.map((col) => ({ row, col, cell: copiedCell(data[source]?.[col], { rows: row - source, cols: 0 }) }));
  });
  return effectiveWrites(data, writes);
}

const insideRange = (range: CellBlock, row: number, col: number): boolean => range.top <= row && row <= range.bottom && range.left <= col && col <= range.right;

const columnLetters = (cell: string): string => /^\s*\$?([A-Za-z]+)/.exec(cell)?.[1]?.toUpperCase() ?? "";

/** A sheet's `notes` with each note on a cell of `range` moved with its row; any other entry kept as written. */
export function sortedNotes(raw: unknown, range: CellBlock, order: readonly number[]): unknown {
  if (!Array.isArray(raw)) return raw;
  const landing = new Map(order.map((source, index) => [source, range.top + index]));
  return raw.map((note: unknown) => {
    if (typeof note !== "object" || note === null || !("cell" in note) || typeof note.cell !== "string") return note;
    const place = readNoteCell(note.cell);
    if (place === null || !insideRange(range, place.row, place.col)) return note;
    const row = landing.get(place.row) ?? place.row;
    return row === place.row ? note : { ...note, cell: `${columnLetters(note.cell)}${row + 1}` };
  });
}

/** What on the sheet a sort may not move: hidden or filtered rows, merged blocks, array formulas and spilled answers. */
export interface SortObstacles {
  hidden: (row: number) => boolean;
  merges: readonly CellBlock[];
  arrays: readonly CellBlock[];
  spills: readonly CellBlock[];
}

const overlaps = (a: CellBlock, b: CellBlock): boolean => a.top <= b.bottom && b.top <= a.bottom && a.left <= b.right && b.left <= a.right;

/** Why the sheet's `obstacles` stop a sort of `range`, or null. */
export function sortObstacle(range: CellBlock, { hidden, merges, arrays, spills }: SortObstacles): string | null {
  const hiddenRow = rowsOf(range).find(hidden);
  if (hiddenRow !== undefined) return `row ${hiddenRow + 1} of the range is hidden, and Excel leaves a hidden row where it is: show it first`;
  if (merges.some((block) => overlaps(block, range))) return "a merged block overlaps the range: unmerge it first, as Excel asks";
  if (arrays.some((block) => overlaps(block, range))) return "an array formula overlaps the range, and Excel does not change part of one";
  if (spills.some((block) => overlaps(block, range))) return "a formula's spilled answer overlaps the range, and a sort would move only its first cell";
  return null;
}

/** `range` cut to the rows `data` holds: rows past them are empty, sort last and stay where they are. */
export const rangeWithinData = (range: CellBlock, dataRows: number): CellBlock => ({ ...range, bottom: Math.min(range.bottom, dataRows - 1) });

/** `block` after the rows of `range` land in `order`: its part outside the range as it was, and each of its rows inside
 *  the range, cut to its columns there, moved to where that row lands. */
export function sortedBlocks(block: CellBlock, range: CellBlock, order: readonly number[]): CellBlock[] {
  const [top, bottom] = [Math.max(block.top, range.top), Math.min(block.bottom, range.bottom)];
  const [left, right] = [Math.max(block.left, range.left), Math.min(block.right, range.right)];
  if (top > bottom || left > right) return [block];
  const outside = [
    { ...block, bottom: top - 1 },
    { ...block, top: bottom + 1 },
    { ...block, top, bottom, right: left - 1 },
    { ...block, top, bottom, left: right + 1 },
  ].filter((part) => part.top <= part.bottom && part.left <= part.right);
  const landing = new Map(order.map((source, index) => [source, range.top + index]));
  const inside = rowsOf({ ...range, top, bottom }).map((row) => {
    const landed = landing.get(row) ?? row;
    return { top: landed, bottom: landed, left, right };
  });
  return [...outside, ...inside];
}
