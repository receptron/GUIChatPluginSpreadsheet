// What an agent asked about in explain, dependents and goalSeek, read with one line for each part
// that cannot be read: an agent reads silence as "nothing to report", so a malformed request is answered.

import { isRecord } from "../engine/guards";
import { cut } from "./explainText";
import type { GoalSeekRequest } from "./goalSeekCells";

/** How many lines about unreadable requests one reply lists; the rest are counted. */
export const ASKED_PROBLEMS_LISTED = 5;

/** The requests that can be run, and a line for each part that cannot be read. */
export interface Asked<T> {
  requests: T[];
  problems: string[];
}

const GOAL_SEEK_SHAPE = '{ "cell": "Model!C1", "value": 100, "changing": "Inputs!B1" }';

/** What a value is, as a short phrase: `the text "B1"`, `the number 5`, `an object`. */
export function describeValue(value: unknown): string {
  if (value === undefined) return "missing";
  if (value === null) return "null";
  if (typeof value === "string") return `the text "${cut(value)}"`;
  if (typeof value === "number" || typeof value === "boolean") return `${typeof value === "number" ? "the number " : ""}${String(value)}`;
  return Array.isArray(value) ? "a list" : "an object";
}

/** A list's entries with every hole read as missing, since flatMap and filter skip holes. */
const entriesOf = (list: unknown[]): unknown[] => Array.from(list);

const isAbsent = (raw: unknown): boolean => raw === undefined || raw === null;

/** The cells asked for in `field`: a list of texts such as ["Summary!B4"]. */
export function askedCells(field: string, raw: unknown): Asked<string> {
  if (isAbsent(raw)) return { requests: [], problems: [] };
  if (!Array.isArray(raw)) return { requests: [], problems: [`${field} must be a list of cells such as ["Summary!B4"], not ${describeValue(raw)}.`] };
  const entries = entriesOf(raw);
  const problems = entries.flatMap((entry, index) =>
    typeof entry === "string" ? [] : [`${field} entry ${index + 1} is ${describeValue(entry)}, not a cell such as "Summary!B4".`],
  );
  return { requests: entries.filter((entry): entry is string => typeof entry === "string"), problems };
}

/** What is wrong with each field of one goal seek entry; none when it can be run. */
function goalSeekFieldProblems(entry: Record<string, unknown>): string[] {
  const text = (key: string): string[] => (typeof entry[key] === "string" ? [] : [`"${key}" is ${describeValue(entry[key])}, not a cell name`]);
  const value = entry["value"];
  const number = typeof value === "number" && Number.isFinite(value) ? [] : [`"value" is ${describeValue(value)}, not a finite number`];
  return [...text("cell"), ...number, ...text("changing")];
}

/** The line for one goal seek entry that cannot be run, or null when it can. */
function goalSeekEntryProblem(entry: unknown, index: number): string | null {
  if (!isRecord(entry)) return `goalSeek entry ${index + 1} is ${describeValue(entry)}, not an object such as ${GOAL_SEEK_SHAPE}.`;
  const problems = goalSeekFieldProblems(entry);
  return problems.length === 0 ? null : `goalSeek entry ${index + 1}: ${problems.join("; ")}.`;
}

const isGoalSeekRequest = (entry: unknown): entry is GoalSeekRequest => isRecord(entry) && goalSeekFieldProblems(entry).length === 0;

/** The goal seeks asked for: a list of { cell, value, changing }. */
export function askedGoalSeeks(raw: unknown): Asked<GoalSeekRequest> {
  if (isAbsent(raw)) return { requests: [], problems: [] };
  if (!Array.isArray(raw)) return { requests: [], problems: [`goalSeek must be a list such as [${GOAL_SEEK_SHAPE}], not ${describeValue(raw)}.`] };
  const entries = entriesOf(raw);
  const problems = entries.flatMap((entry, index) => goalSeekEntryProblem(entry, index) ?? []);
  return { requests: entries.filter(isGoalSeekRequest), problems };
}

/** The text a reply carries about the requests it could not read, or "" when there are none. */
export function askedProblemsNote(problems: string[]): string {
  if (problems.length === 0) return "";
  const listed = problems.slice(0, ASKED_PROBLEMS_LISTED).map((line) => `- ${line}`);
  const more = problems.length - ASKED_PROBLEMS_LISTED;
  const tail = more > 0 ? [`- and ${more} more.`] : [];
  return `\nWhat was asked that could not be read, so it is not answered below:\n${[...listed, ...tail].join("\n")}`;
}
