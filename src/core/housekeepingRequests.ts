// The housekeeping edits an agent asks for, read from an entry whose text fields editRequests.ts has checked:
// replace, duplicateSheet, moveSheet, removeDuplicates, splitColumn and trimWhitespace, each with its optional
// fields read or the reason one cannot be. Pure.

import { describeValue } from "./askedRequests";
import type { ReplaceOptions } from "./findReplace";
import { DEFAULT_SPLIT_DELIMITER } from "./textSplit";
import { columnOfLetters } from "./sortRequest";

export type HousekeepingEdit =
  | { op: "replace"; find: string; replacement: string; range: string | null; sheet: string | null; options: ReplaceOptions }
  | { op: "duplicateSheet"; sheet: string; name: string }
  | { op: "moveSheet"; sheet: string; index: number }
  | { op: "removeDuplicates"; range: string; columns: number[] | null }
  | { op: "splitColumn"; range: string; delimiter: string }
  | { op: "trimWhitespace"; range: string };

export type HousekeepingOp = HousekeepingEdit["op"];

/** Each op's text fields, checked before it is read, and the optional fields it reads. */
export const HOUSEKEEPING_SHAPES: Readonly<Record<HousekeepingOp, { texts: readonly string[]; others: readonly string[] }>> = {
  replace: { texts: ["find", "replacement"], others: ["range", "sheet", "matchCase", "matchEntireCell", "searchByRegex", "includeFormulas"] },
  duplicateSheet: { texts: ["sheet", "name"], others: [] },
  moveSheet: { texts: ["sheet"], others: ["index"] },
  removeDuplicates: { texts: ["range"], others: ["columns"] },
  splitColumn: { texts: ["range"], others: ["delimiter"] },
  trimWhitespace: { texts: ["range"], others: [] },
};

export const isHousekeepingOp = (op: string): op is HousekeepingOp => Object.hasOwn(HOUSEKEEPING_SHAPES, op);

const OPTION_KEYS: readonly (keyof ReplaceOptions)[] = ["matchCase", "matchEntireCell", "searchByRegex", "includeFormulas"];

/** A text field that may be left out: its text, null when left out, or why it cannot be read. */
function optionalText(entry: Record<string, unknown>, key: string): string | null | { problem: string } {
  const value = entry[key];
  if (value === undefined) return null;
  return typeof value === "string" ? value : { problem: `"${key}" is ${describeValue(value)}, not text` };
}

/** The replace options given, each false when left out, or why one cannot be read. */
function replaceOptionsOf(entry: Record<string, unknown>): ReplaceOptions | string {
  const wrong = OPTION_KEYS.find((key) => entry[key] !== undefined && typeof entry[key] !== "boolean");
  if (wrong !== undefined) return `"${wrong}" is ${describeValue(entry[wrong])}, not true or false`;
  const on = (key: keyof ReplaceOptions): boolean => entry[key] === true;
  return { matchCase: on("matchCase"), matchEntireCell: on("matchEntireCell"), searchByRegex: on("searchByRegex"), includeFormulas: on("includeFormulas") };
}

function replaceOf(entry: Record<string, unknown>): HousekeepingEdit | string {
  const [range, sheet] = [optionalText(entry, "range"), optionalText(entry, "sheet")];
  if (range !== null && typeof range === "object") return range.problem;
  if (sheet !== null && typeof sheet === "object") return sheet.problem;
  if (range !== null && sheet !== null) return 'give "range" or "sheet", not both (neither searches every sheet)';
  const options = replaceOptionsOf(entry);
  if (typeof options === "string") return options;
  return { op: "replace", find: String(entry["find"]), replacement: String(entry["replacement"]), range, sheet, options };
}

function removeDuplicatesOf(entry: Record<string, unknown>): HousekeepingEdit | string {
  const range = String(entry["range"]);
  const raw = entry["columns"];
  if (raw === undefined) return { op: "removeDuplicates", range, columns: null };
  if (!Array.isArray(raw) || raw.length === 0) return `"columns" is ${describeValue(raw)}, not a list of column letters such as ["A", "C"]`;
  const columns = raw.map(columnOfLetters);
  const bad = columns.indexOf(-1);
  if (bad >= 0) return `entry ${bad + 1} of "columns" is ${describeValue(raw[bad])}, not a column letter such as "C"`;
  return { op: "removeDuplicates", range, columns };
}

function moveSheetOf(entry: Record<string, unknown>): HousekeepingEdit | string {
  const index = entry["index"];
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0) return `"index" is ${describeValue(index)}, not a tab position counted from 0`;
  return { op: "moveSheet", sheet: String(entry["sheet"]), index };
}

function splitColumnOf(entry: Record<string, unknown>): HousekeepingEdit | string {
  const delimiter = optionalText(entry, "delimiter") ?? DEFAULT_SPLIT_DELIMITER;
  if (typeof delimiter === "object") return delimiter.problem;
  if (delimiter === "") return '"delimiter" is empty: give the text the cells are split at';
  return { op: "splitColumn", range: String(entry["range"]), delimiter };
}

/** The housekeeping edit an entry asks for, its text fields already checked, or why it cannot be read. */
export function housekeepingEditOf(op: HousekeepingOp, entry: Record<string, unknown>): HousekeepingEdit | string {
  if (op === "replace") return replaceOf(entry);
  if (op === "removeDuplicates") return removeDuplicatesOf(entry);
  if (op === "moveSheet") return moveSheetOf(entry);
  if (op === "splitColumn") return splitColumnOf(entry);
  if (op === "duplicateSheet") return { op, sheet: String(entry["sheet"]), name: String(entry["name"]) };
  return { op, range: String(entry["range"]) };
}
