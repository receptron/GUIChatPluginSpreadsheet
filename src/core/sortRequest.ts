// The sort levels a sort edit asks for, read from its "by": each a column letter such as "C", an optional
// "descending", and at most one of a custom "order" and a "fill" or text "color" to put on top, or the reason the
// list cannot be read. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { EXCEL_COLUMNS } from "agentcalc/internal/excelGrid";
import { columnToIndex } from "agentcalc/internal/parser";
import { describeValue } from "./askedRequests";
import type { SortKey } from "./sortEdit";
import type { SortRank } from "./sortRank";
import { readColour } from "./styleColour";
import { unknownFieldsProblem } from "./knownFields";

const COLUMN_LETTERS = /^\s*\$?([A-Za-z]{1,3})\s*$/;

/** A column written as its letters ("C", "$c") as its 0-based index, or -1 when it names no column of Excel's grid. */
export function columnOfLetters(written: unknown): number {
  const letters = typeof written === "string" ? COLUMN_LETTERS.exec(written)?.[1] : undefined;
  const column = letters === undefined ? -1 : columnToIndex(letters.toUpperCase());
  return column >= 0 && column < EXCEL_COLUMNS ? column : -1;
}

const RANK_FIELDS = ["order", "fill", "color"] as const;

const isOrderValue = (value: unknown): value is string | number | boolean =>
  typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value));

/** A level's "order", or why it is not a list of values. */
function orderOf(raw: unknown, label: string): SortRank | string {
  if (!Array.isArray(raw)) return `${label}: "order" is ${describeValue(raw)}, not a list of values such as ["High", "Medium", "Low"]`;
  if (raw.length === 0) return `${label}: "order" is an empty list, which names no value to put first`;
  const odd = raw.findIndex((value) => !isOrderValue(value));
  if (odd >= 0) return `${label}: entry ${odd + 1} of "order" is ${describeValue(raw[odd])}, not a text, number or true or false`;
  return { order: raw.filter(isOrderValue) };
}

/** The custom order or colour a level ranks by, null for a plain level, or why it cannot be read. */
function sortRankOf(entry: Record<string, unknown>, label: string): SortRank | null | string {
  const given = RANK_FIELDS.filter((field) => entry[field] !== undefined);
  if (given.length > 1) return `${label}: ${given.map((field) => `"${field}"`).join(" and ")} cannot be given together, as a level sorts one way`;
  const [field] = given;
  if (field === undefined) return null;
  if (field === "order") return orderOf(entry["order"], label);
  const colour = readColour(entry[field]);
  if (colour === null) return `${label}: "${field}" is ${describeValue(entry[field])}, not a colour such as "#ffff00" or "yellow"`;
  return field === "fill" ? { fill: colour } : { color: colour };
}

/** One level of "by", or why it cannot be read. */
function sortKeyOf(entry: unknown, index: number): SortKey | string {
  const label = `entry ${index + 1} of "by"`;
  if (!isRecord(entry)) return `${label} is ${describeValue(entry)}, not an object such as {"column": "C", "descending": true}`;
  const unknown = unknownFieldsProblem(entry, ["column", "descending", ...RANK_FIELDS], label);
  if (unknown !== null) return unknown;
  const column = columnOfLetters(entry["column"]);
  if (column < 0) return `${label}: "column" is ${describeValue(entry["column"])}, not a column letter such as "C"`;
  const descending = entry["descending"] ?? false;
  if (typeof descending !== "boolean") return `${label}: "descending" is ${describeValue(descending)}, not true or false`;
  const rank = sortRankOf(entry, label);
  if (typeof rank === "string") return rank;
  return rank === null ? { column, descending } : { column, descending, rank };
}

/** The levels "by" asks for, in order, or the first reason one cannot be read. */
export function sortKeysOf(raw: unknown): SortKey[] | string {
  if (!Array.isArray(raw)) return `"by" is ${describeValue(raw)}, not a list such as [{"column": "C", "descending": true}]`;
  const read = raw.map(sortKeyOf);
  const problem = read.find((key): key is string => typeof key === "string");
  return problem ?? read.filter((key): key is SortKey => typeof key !== "string");
}
