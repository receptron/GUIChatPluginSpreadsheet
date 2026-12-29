// What `confirm` may change (Revision 25, §5): the user's answers about the existing `table@1` reading. A field's
// role, type or unit and a part's missing-value texts are set or confirmed as they are; the settings that decide
// which cells are read are only confirmed, since changing them is `accept`. Pure.

import { checkList, firstProblem, isRecord, isText, optional, type Problem } from "./checks.js";
import { descriptionProblem, isDataDescription, sameUuid } from "./guards.js";
import { COLUMN_LETTERS, TABLE1_ID } from "./table1.js";
import type { DataDescription, DataPart } from "./types.js";

const PART_SETTINGS = ["sheet", "range", "headerRows", "exclude", "missingValues", "csv"] as const;
const SETTABLE_PROPERTIES = ["role", "type", "unit"] as const;
// A field's column decides which cells are read, so it can be confirmed but only `accept` changes it.
const FIELD_PROPERTIES = [...SETTABLE_PROPERTIES, "column"] as const;
export type PartSetting = (typeof PART_SETTINGS)[number];
export type FieldProperty = (typeof FIELD_PROPERTIES)[number];

export interface FieldAnswer {
  /** The field's column letters, in either case. */
  column: string;
  /** New values. `null` removes `type` or `unit`; `role` is required by `table@1` and cannot be removed. */
  set?: { role?: string; type?: string | null; unit?: string | null };
  /** Properties confirmed as they are. */
  confirm?: FieldProperty[];
}

export interface PartAnswer {
  part: string;
  /** Settings confirmed as they are. Changing `sheet`, `range`, `headerRows`, `csv` or `exclude` is `accept`. */
  settings?: PartSetting[];
  /** New missing-value texts; `null` removes them. Recorded as confirmed. */
  set?: { missingValues?: string[] | null };
  fields?: FieldAnswer[];
}

export interface ConfirmChange {
  parts: PartAnswer[];
}

const KNOWN_EXTENSIONS = new Set([TABLE1_ID]);
const SETTING_NAMES = new Set<string>(PART_SETTINGS);
const PROPERTY_NAMES = new Set<string>(FIELD_PROPERTIES);
const SETTABLE_NAMES = new Set<string>(SETTABLE_PROPERTIES);

const checkNames = (value: unknown, at: string, names: Set<string>): Problem =>
  checkList(value, at, (item, itemAt) => (typeof item === "string" && names.has(item) ? null : `${itemAt} is not one of ${[...names].join(", ")}`));

function checkSet(value: unknown, at: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  const unknown = Object.keys(value).find((key) => !SETTABLE_NAMES.has(key));
  if (unknown !== undefined) return `${at}.${unknown} cannot be set by confirm`;
  if (value["role"] !== undefined && !isText(value["role"])) return `${at}.role must be a non-empty string`;
  const bad = ["type", "unit"].find((key) => value[key] !== undefined && value[key] !== null && !isText(value[key]));
  return bad === undefined ? null : `${at}.${bad} must be a non-empty string or null`;
}

/** Present entries only: an answer property left `undefined` answers nothing. */
const defined = (value: unknown): [string, unknown][] => (isRecord(value) ? Object.entries(value).filter(([, item]) => item !== undefined) : []);

const listLength = (value: unknown): number => (Array.isArray(value) ? value.length : 0);

function checkFieldAnswer(value: unknown, at: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  if (typeof value["column"] !== "string" || !COLUMN_LETTERS.test(value["column"])) return `${at}.column must be column letters such as "C"`;
  const problem = firstProblem(
    () => optional(value["set"], () => checkSet(value["set"], `${at}.set`)),
    () => optional(value["confirm"], () => checkNames(value["confirm"], `${at}.confirm`, PROPERTY_NAMES)),
  );
  return problem ?? (defined(value["set"]).length + listLength(value["confirm"]) === 0 ? `${at} answers nothing` : null);
}

const firstRepeat = (values: string[]): string | undefined => values.find((value, index) => values.indexOf(value) !== index);

/** `key` of each record in `list`, as text, normalised by `fold`. */
const keysOf = (list: unknown, key: string, fold: (text: string) => string): string[] =>
  Array.isArray(list) ? list.filter(isRecord).map((item) => fold(String(item[key]))) : [];

function checkRepeat(list: unknown, key: string, fold: (text: string) => string, at: string): Problem {
  const twice = firstRepeat(keysOf(list, key, fold));
  return twice === undefined ? null : `${at} answers ${key} ${twice} twice`;
}

function checkPartSet(value: unknown, at: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  const unknown = Object.keys(value).find((key) => key !== "missingValues");
  if (unknown !== undefined) return `${at}.${unknown} cannot be set by confirm`;
  const texts = value["missingValues"];
  if (texts === undefined || texts === null) return null;
  return checkList(texts, `${at}.missingValues`, (item, itemAt) => (typeof item === "string" ? null : `${itemAt} must be a string`));
}

function checkPartAnswer(value: unknown, at: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  if (typeof value["part"] !== "string") return `${at}.part must be a part id`;
  if (listLength(value["settings"]) + listLength(value["fields"]) + defined(value["set"]).length === 0) return `${at} answers nothing`;
  return firstProblem(
    () => optional(value["set"], () => checkPartSet(value["set"], `${at}.set`)),
    () => optional(value["settings"], () => checkNames(value["settings"], `${at}.settings`, SETTING_NAMES)),
    () => optional(value["fields"], () => checkList(value["fields"], `${at}.fields`, checkFieldAnswer)),
    () => checkRepeat(value["fields"], "column", (text) => text.toUpperCase(), `${at}.fields`),
  );
}

/** Why `change` is not a well-formed answer, or null. */
export function changeProblem(change: unknown): Problem {
  if (!isRecord(change) || !Array.isArray(change["parts"]) || change["parts"].length === 0) return "change.parts must be a non-empty array";
  return checkList(change["parts"], "change.parts", checkPartAnswer) ?? checkRepeat(change["parts"], "part", (text) => text.toLowerCase(), "change.parts");
}

const union = (stored: unknown, added: string[]): string[] => [...new Set([...(Array.isArray(stored) ? stored : []), ...added])];

interface Answered {
  value: Record<string, unknown>;
  changed: boolean;
}

/** `null` in an answer removes the property; every other stored property, unknown ones included, is kept. */
function answerField(field: Record<string, unknown>, answer: FieldAnswer): Answered {
  const set = defined(answer.set);
  const removed = new Set(set.filter(([, item]) => item === null).map(([key]) => key));
  const changed = set.some(([key, item]) => (field[key] ?? null) !== item);
  const kept = Object.entries({ ...field, ...Object.fromEntries(set) }).filter(([key]) => !removed.has(key));
  const confirmed = union(field["confirmed"], [...set.map(([key]) => key), ...(answer.confirm ?? [])]);
  return { value: { ...Object.fromEntries(kept), confirmed }, changed };
}

/** The field the answer names, or why there is not exactly one. */
function matchField(fields: Record<string, unknown>[], column: string): number | string {
  const matches = fields.flatMap((field, index) => (String(field["column"]).toUpperCase() === column.toUpperCase() ? [index] : []));
  return matches.length === 1 ? (matches[0] ?? -1) : `${matches.length === 0 ? "no" : "more than one"} field in column ${column}`;
}

function answerFields(fields: Record<string, unknown>[], answers: FieldAnswer[]): { fields: Record<string, unknown>[]; changed: boolean } | string {
  const indexes = answers.map((answer) => matchField(fields, answer.column));
  const missing = indexes.find((index): index is string => typeof index === "string");
  if (missing !== undefined) return missing;
  const answered = fields.map((field, index): Answered => {
    const answer = answers[indexes.indexOf(index)];
    return answer === undefined ? { value: field, changed: false } : answerField(field, answer);
  });
  return { fields: answered.map((field) => field.value), changed: answered.some((field) => field.changed) };
}

const sameValue = (stored: unknown, given: unknown): boolean => JSON.stringify(stored ?? null) === JSON.stringify(given);

/** The part's settings with its answer applied: missing-value texts set or removed, the answered names confirmed. */
function answerSettings(table: Record<string, unknown>, answer: PartAnswer): Answered {
  const missing = answer.set?.missingValues;
  const answered = [...(missing === undefined ? [] : ["missingValues"]), ...(answer.settings ?? [])];
  const kept = Object.entries(table).filter(([key]) => !(key === "missingValues" && missing === null));
  const replaced = missing === undefined || missing === null ? {} : { missingValues: missing };
  const confirmed = answered.length === 0 ? {} : { confirmed: union(table["confirmed"], answered) };
  return { value: { ...Object.fromEntries(kept), ...replaced, ...confirmed }, changed: missing !== undefined && !sameValue(table["missingValues"], missing) };
}

const isRecordList = (value: unknown): value is Record<string, unknown>[] => Array.isArray(value) && value.every(isRecord);

/** Settings whose absence is itself what the user can confirm: no exclusions, no missing-value texts. */
const ABSENCE_IS_A_READING: ReadonlySet<string> = new Set(["exclude", "missingValues"]);

/** The first of `settings` that `table` does not hold and whose absence is no reading, so cannot be confirmed. */
export const lackedSetting = (table: unknown, settings: readonly string[]): string | undefined =>
  settings.find((setting) => !ABSENCE_IS_A_READING.has(setting) && !(isRecord(table) && table[setting] !== undefined));

function answerPart(part: DataPart, answer: PartAnswer): { part: DataPart; changed: boolean } | string {
  const unknown = (part.requires ?? []).find((id) => !KNOWN_EXTENSIONS.has(id));
  if (unknown !== undefined) return `part ${part.id} requires ${unknown}, which this reader does not know`;
  const table = part.extensions[TABLE1_ID];
  if (!isRecord(table) || !isRecordList(table["fields"])) return `part ${part.id} has no ${TABLE1_ID} reading`;
  const lacked = lackedSetting(table, answer.settings ?? []);
  if (lacked !== undefined) return `part ${answer.part} has no ${lacked} to confirm`;
  const fields = answerFields(table["fields"], answer.fields ?? []);
  if (typeof fields === "string") return `part ${part.id}: ${fields}`;
  const settings = answerSettings(table, answer);
  const next = { ...settings.value, fields: fields.fields };
  return { part: { ...part, extensions: { ...part.extensions, [TABLE1_ID]: next } }, changed: fields.changed || settings.changed };
}

type PartsResult = { parts: DataPart[]; changed: boolean } | string;

function answerParts(parts: DataPart[], answers: PartAnswer[]): PartsResult {
  const unmatched = answers.find((answer) => !parts.some((part) => sameUuid(part.id, answer.part)));
  if (unmatched !== undefined) return `no part ${unmatched.part}`;
  return parts.reduce<PartsResult>(
    (done, part) => {
      if (typeof done === "string") return done;
      const answer = answers.find((candidate) => sameUuid(candidate.part, part.id));
      const result = answer === undefined ? { part, changed: false } : answerPart(part, answer);
      return typeof result === "string" ? result : { parts: [...done.parts, result.part], changed: done.changed || result.changed };
    },
    { parts: [], changed: false },
  );
}

/** The answered description, or why it cannot be answered. A changed value gives a new `interpretation` from
 *  `newInterpretation`; confirming values as they are keeps it, so data derived from this reading stays fresh. */
export function applyConfirm(
  description: DataDescription,
  change: ConfirmChange,
  newInterpretation: () => string,
): { edited: DataDescription; readingChanged: boolean } | { problem: string } {
  const unknown = (description.requires ?? []).find((id) => !KNOWN_EXTENSIONS.has(id));
  if (unknown !== undefined) return { problem: `the dataset requires ${unknown}, which this reader does not know` };
  const answered = answerParts(description.parts ?? [], change.parts);
  if (typeof answered === "string") return { problem: answered };
  const interpretation = answered.changed ? newInterpretation() : description.interpretation;
  const next: unknown = { ...description, parts: answered.parts, interpretation };
  if (!isDataDescription(next)) return { problem: descriptionProblem(next) ?? "not a description" };
  return { edited: next, readingChanged: answered.changed };
}
