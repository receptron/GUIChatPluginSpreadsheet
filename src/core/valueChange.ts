// How a formula cell's result changed across an edit: its value before and after, and the table it
// spilled. Errors gained or lost come first, then numbers by the size of their relative change, then
// any other change, then the results that stayed the same. Pure.

import { isSpreadsheetErrorValue } from "../engine/spreadsheet-errors";
import { valueText } from "./explainText";

/** A formula cell's result: its value, and the table it spilled with that value at its top left
 *  (the value alone, one by one, when it spilled none). */
export interface ResultState {
  value: unknown;
  table: unknown[][];
}

export type ValueMove =
  | { kind: "same" }
  | { kind: "intoError" }
  | { kind: "outOfError" }
  | { kind: "number"; difference: number; relative: number | null }
  | { kind: "other" }
  | { kind: "new" };

export type TableMove = { kind: "same" } | { kind: "resized"; before: TableSize; after: TableSize } | { kind: "values" };

export interface TableSize {
  rows: number;
  cols: number;
}

export interface ResultChange {
  value: ValueMove;
  table: TableMove;
}

/** Significant digits a difference is written with: enough to drop the float noise of a subtraction. */
const DIFFERENCE_DIGITS = 15;
/** Significant digits a relative change is written with, as a percentage. */
const PERCENT_DIGITS = 3;
const PERCENT = 100;

const isBlank = (value: unknown): boolean => value === undefined || value === null || value === "";

/** Whether two calculated values are the same result: errors by code, a blank and "" alike. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (isSpreadsheetErrorValue(a) || isSpreadsheetErrorValue(b)) return isSpreadsheetErrorValue(a) && isSpreadsheetErrorValue(b) && a.code === b.code;
  if (isBlank(a) || isBlank(b)) return isBlank(a) && isBlank(b);
  return a === b;
}

function valueMove(before: unknown, after: unknown): ValueMove {
  if (sameValue(before, after)) return { kind: "same" };
  const [wasError, isError] = [isSpreadsheetErrorValue(before), isSpreadsheetErrorValue(after)];
  if (wasError !== isError) return { kind: isError ? "intoError" : "outOfError" };
  if (typeof before !== "number" || typeof after !== "number") return { kind: "other" };
  const difference = after - before;
  return { kind: "number", difference, relative: before === 0 ? null : difference / Math.abs(before) };
}

const sizeOf = (table: unknown[][]): TableSize => ({ rows: table.length, cols: table.reduce((widest, row) => Math.max(widest, row.length), 0) });

/** Whether two tables of one size hold the same values past their top left, which the value itself compares. */
const sameTable = (a: unknown[][], b: unknown[][]): boolean =>
  a.every((row, r) => row.every((value, c) => (r === 0 && c === 0) || sameValue(value, b[r]?.[c])));

function tableMove(before: unknown[][], after: unknown[][]): TableMove {
  const [was, is] = [sizeOf(before), sizeOf(after)];
  if (was.rows !== is.rows || was.cols !== is.cols) return { kind: "resized", before: was, after: is };
  return sameTable(before, after) ? { kind: "same" } : { kind: "values" };
}

/** How a result changed; `before` is null for a cell that held no formula before the edit. */
export function resultChange(before: ResultState | null, after: ResultState): ResultChange {
  if (before === null) return { value: { kind: "new" }, table: { kind: "same" } };
  return { value: valueMove(before.value, after.value), table: tableMove(before.table, after.table) };
}

export const isUnchanged = (change: ResultChange): boolean => change.value.kind === "same" && change.table.kind === "same";

/** Where each sort of change goes in the reply: lower first. */
const RANK = { errorTurn: 0, relative: 1, fromZero: 2, other: 3, unchanged: 4 } as const;

function rankOf({ value, table }: ResultChange): number {
  if (value.kind === "intoError" || value.kind === "outOfError") return RANK.errorTurn;
  if (value.kind === "number") return value.relative === null ? RANK.fromZero : RANK.relative;
  return value.kind === "same" && table.kind === "same" ? RANK.unchanged : RANK.other;
}

const relativeSize = ({ value }: ResultChange): number => (value.kind === "number" && value.relative !== null ? Math.abs(value.relative) : 0);

/** The reply's order: errors gained or lost, then the largest relative changes, then other changes, then the unchanged. */
export const changeOrder = (a: ResultChange, b: ResultChange): number => rankOf(a) - rankOf(b) || relativeSize(b) - relativeSize(a);

const signed = (value: number, digits: number): string => `${value > 0 ? "+" : ""}${Number(value.toPrecision(digits))}`;

/** `(+200, +20%)`, `(became an error)`, or "" for a change with nothing to add. */
function moveNote(move: ValueMove): string {
  if (move.kind === "intoError") return " (became an error)";
  if (move.kind === "outOfError") return " (no longer an error)";
  if (move.kind !== "number") return "";
  const relative = move.relative === null ? "" : `, ${signed(move.relative * PERCENT, PERCENT_DIGITS)}%`;
  return ` (${signed(move.difference, DIFFERENCE_DIGITS)}${relative})`;
}

function tableNote(move: TableMove): string {
  if (move.kind === "resized") return `, spilling ${move.before.rows}x${move.before.cols} -> ${move.after.rows}x${move.after.cols}`;
  return move.kind === "values" ? ", other values of its spilled table changed" : "";
}

/** `: 1000 -> 1200 (+200, +20%)`, ` = 11, unchanged`, ` = 5, no formula there before the edit`: what follows the cell's name. */
export function changeText(before: ResultState | null, after: ResultState, change: ResultChange): string {
  const now = valueText(after.value);
  if (before === null) return ` = ${now}, no formula there before the edit`;
  if (isUnchanged(change)) return ` = ${now}, unchanged`;
  return `: ${valueText(before.value)} -> ${now}${moveNote(change.value)}${tableNote(change.table)}`;
}
