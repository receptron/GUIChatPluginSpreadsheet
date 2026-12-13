// The sort levels a sort edit asks for, read from its "by": each a column letter such as "C" and an optional
// "descending", or the reason the list cannot be read. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { EXCEL_COLUMNS } from "agentcalc/internal/excelGrid";
import { columnToIndex } from "agentcalc/internal/parser";
import { describeValue } from "./askedRequests";
import type { SortKey } from "./sortEdit";
import { unknownFieldsProblem } from "./knownFields";

const COLUMN_LETTERS = /^\s*\$?([A-Za-z]{1,3})\s*$/;

/** A column written as its letters ("C", "$c") as its 0-based index, or -1 when it names no column of Excel's grid. */
export function columnOfLetters(written: unknown): number {
  const letters = typeof written === "string" ? COLUMN_LETTERS.exec(written)?.[1] : undefined;
  const column = letters === undefined ? -1 : columnToIndex(letters.toUpperCase());
  return column >= 0 && column < EXCEL_COLUMNS ? column : -1;
}

/** One level of "by", or why it cannot be read. */
function sortKeyOf(entry: unknown, index: number): SortKey | string {
  const label = `entry ${index + 1} of "by"`;
  if (!isRecord(entry)) return `${label} is ${describeValue(entry)}, not an object such as {"column": "C", "descending": true}`;
  const unknown = unknownFieldsProblem(entry, ["column", "descending"], label);
  if (unknown !== null) return unknown;
  const column = columnOfLetters(entry["column"]);
  if (column < 0) return `${label}: "column" is ${describeValue(entry["column"])}, not a column letter such as "C"`;
  const descending = entry["descending"] ?? false;
  if (typeof descending !== "boolean") return `${label}: "descending" is ${describeValue(descending)}, not true or false`;
  return { column, descending };
}

/** The levels "by" asks for, in order, or the first reason one cannot be read. */
export function sortKeysOf(raw: unknown): SortKey[] | string {
  if (!Array.isArray(raw)) return `"by" is ${describeValue(raw)}, not a list such as [{"column": "C", "descending": true}]`;
  const read = raw.map(sortKeyOf);
  const problem = read.find((key): key is string => typeof key === "string");
  return problem ?? read.filter((key): key is SortKey => typeof key !== "string");
}
