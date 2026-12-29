// What the model is shown about a dataset (Revision 25, §9 steps 3 and 7, §8): bounded text, freshness first, then the
// reading and what in it is inferred or confirmed. Strings from the description are quoted and cut, so none can pass for
// a line of this text; a restricted description shows only structure. Pure.

import { isRecord } from "./checks.js";
import { BudgetTooSmallError } from "./errors.js";
import { uuidKey } from "./guards.js";
import type { VerifiedData } from "./readVerified.js";
import { TABLE1_ID } from "./table1.js";
import type { DataDescription, DataPart } from "./types.js";

export interface DescribeOptions {
  maxChars: number;
  /** Only this part. */
  part?: string;
  /** The first field shown of each part, from 0. */
  fieldOffset?: number;
  /** At most this many fields of each part. */
  fieldLimit?: number;
}

export interface ModelView {
  text: string;
  /** What a later `confirm`, `accept` or `updateDescription` expects; kept out of the text. */
  token: string | null;
}

/** Longest a string from the description is shown, before it is cut. */
const MAX_VALUE_CHARS = 200;
/** Paths listed for each kind of warning before the rest are counted. */
const MAX_LISTED = 3;
const STOP_MARKER = "[stopped: more not shown; ask for a part or a later fieldOffset]";
const SETTINGS = ["sheet", "range", "headerRows", "csv", "exclude", "missingValues"] as const;
const FIELD_PROPERTIES = ["role", "type", "unit", "column"] as const;
const FIELD_TEXTS = ["role", "type", "unit", "header", "description"] as const;

const cut = (text: string): string => (text.length > MAX_VALUE_CHARS ? `${text.slice(0, MAX_VALUE_CHARS)}…` : text);

/** A value from the description as shown: a string cut and quoted, anything else as cut JSON. Either way line breaks and
 *  quotes inside strings are escaped, so it stays on its line. */
const quoted = (value: unknown): string => (typeof value === "string" ? JSON.stringify(cut(value)) : cut(JSON.stringify(value) ?? "null"));

const listed = (label: string, paths: string[]): string[] => {
  if (paths.length === 0) return [];
  const more = paths.length > MAX_LISTED ? `, +${paths.length - MAX_LISTED} more` : "";
  return [`${label} (${paths.length}): ${paths.slice(0, MAX_LISTED).map(quoted).join(", ")}${more}`];
};

/** The status every view starts with: which dataset, its state, why, and whether questions may be asked. */
function statusLines(verified: VerifiedData): string[] {
  const { result } = verified;
  const lines = [
    `dataset ${verified.ref.id} at ${quoted(verified.ref.path)}: ${result.state}`,
    ...(result.primaryMissing ? ["the primary file is missing"] : []),
    ...listed("own files changed", result.changedLocal),
    ...listed("own files not verified", result.unverifiedLocal),
    ...listed("inputs changed", result.changedInputs),
    ...listed("inputs not verified", result.unverifiedInputs),
  ];
  if (verified.description === null) return [...lines, "the description cannot be used"];
  const questions = result.state === "fresh" ? "questions may be asked" : "no questions until it is recovered; confirmations shown were made before the change";
  return [...lines, questions];
}

const stringList = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

/** Which of `names` the holder has and confirmed, and which it has without confirmation. */
function provenance(holder: Record<string, unknown>, names: readonly string[], fresh: boolean): string {
  const confirmed = stringList(holder["confirmed"]).filter((name) => names.includes(name));
  const inferred = names.filter((name) => holder[name] !== undefined && !confirmed.includes(name));
  const label = fresh ? "confirmed" : "confirmed before the change";
  return `${label}: ${confirmed.join(", ") || "none"}; inferred: ${inferred.join(", ") || "none"}`;
}

/** The dataset-wide lines: what it is, its files and its notes; only counts and file names when restricted. */
function datasetLines(description: DataDescription, restricted: boolean): string[] {
  const members = (description.members ?? []).map((member) => member.name);
  const counts = [...listed("members", members), `inputs: ${description.inputs?.length ?? 0}`, `notes: ${description.notes?.length ?? 0}`];
  if (restricted) return ["values are restricted: only structure is shown", ...counts];
  const texts = [
    `format: ${quoted(description.format)}`,
    ...(description.title === undefined ? [] : [`title: ${quoted(description.title)}`]),
    ...(description.summary === undefined ? [] : [`summary: ${quoted(description.summary)}`]),
  ];
  const notes = (description.notes ?? []).slice(-MAX_LISTED).map((note) => `note (${note.source}): ${quoted(note.text)}`);
  return [...texts, ...counts, ...notes];
}

/** The settings of a `table@1` reading; when restricted, only its range and header rows. */
function settingLines(table: Record<string, unknown>, restricted: boolean, fresh: boolean): string[] {
  const shown = restricted ? (["range", "headerRows"] as const) : SETTINGS.filter((name) => name !== "exclude");
  const values = shown
    .filter((name) => table[name] !== undefined)
    .map((name) => `${name} ${name === "range" || name === "headerRows" ? String(table[name]) : quoted(table[name])}`);
  const exclusions = (Array.isArray(table["exclude"]) ? table["exclude"].filter(isRecord) : []).map((item) =>
    restricted ? `exclude ${String(item["range"])}` : `exclude ${String(item["range"])} ${quoted(item["reason"])} (${String(item["source"])})`,
  );
  return [`reading: ${values.join(", ") || "none"}`, `settings ${provenance(table, SETTINGS, fresh)}`, ...exclusions];
}

function fieldLine(field: Record<string, unknown>, restricted: boolean, fresh: boolean): string {
  const texts = restricted ? [] : FIELD_TEXTS.filter((name) => field[name] !== undefined).map((name) => `${name} ${quoted(field[name])}`);
  return `field ${String(field["column"])}: ${texts.join(", ") || "-"} | ${provenance(field, FIELD_PROPERTIES, fresh)}`;
}

function fieldLines(table: Record<string, unknown>, options: DescribeOptions, restricted: boolean, fresh: boolean): string[] {
  const fields = Array.isArray(table["fields"]) ? table["fields"].filter(isRecord) : [];
  const offset = options.fieldOffset ?? 0;
  const window = fields.slice(offset, options.fieldLimit === undefined ? undefined : offset + options.fieldLimit);
  const head = `fields ${window.length === 0 ? "none" : `${offset + 1}-${offset + window.length}`} of ${fields.length}`;
  return [head, ...window.map((field) => fieldLine(field, restricted, fresh))];
}

function partLines(part: DataPart, options: DescribeOptions, restricted: boolean, fresh: boolean): string[] {
  const others = Object.keys(part.extensions).filter((id) => id !== TABLE1_ID);
  const head = restricted ? `part ${part.id}` : `part ${part.id} kind ${quoted(part.kind)}`;
  const extensions = others.length === 0 ? [] : [restricted ? `other extensions: ${others.length}` : `other extensions: ${others.map(quoted).join(", ")}`];
  const table = part.extensions[TABLE1_ID];
  if (!isRecord(table)) return [head, "no table@1 reading", ...extensions];
  return [head, ...settingLines(table, restricted, fresh), ...fieldLines(table, options, restricted, fresh), ...extensions];
}

function bodyLines(description: DataDescription, options: DescribeOptions, fresh: boolean): string[] {
  const restricted = description.access?.modelMayReadValues === false;
  const parts = (description.parts ?? []).filter((part) => options.part === undefined || uuidKey(part.id) === uuidKey(options.part));
  const missing = options.part !== undefined && parts.length === 0 ? [`no part ${options.part}`] : [];
  return [
    ...datasetLines(description, restricted),
    `parts: ${description.parts?.length ?? 0}`,
    ...missing,
    ...parts.flatMap((part) => partLines(part, options, restricted, fresh)),
  ];
}

/** `lines` after `head`, as many as fit in `maxChars`, then the stop marker if any were left out. */
function fitted(head: string, lines: string[], maxChars: number): string {
  return lines.reduce(
    (done, line, index) => {
      if (done.stopped) return done;
      const next = `${done.text}\n${line}`;
      const room = index === lines.length - 1 ? maxChars : maxChars - STOP_MARKER.length - 1;
      return next.length <= room ? { text: next, stopped: false } : { text: `${done.text}\n${STOP_MARKER}`, stopped: true };
    },
    { text: head, stopped: false },
  ).text;
}

const isCount = (value: unknown): boolean => value === undefined || (Number.isSafeInteger(value) && Number(value) >= 0);

function requireOptions(options: DescribeOptions): void {
  if (!Number.isSafeInteger(options.maxChars) || options.maxChars <= 0) throw new TypeError("maxChars must be a positive integer");
  if (!isCount(options.fieldOffset) || !isCount(options.fieldLimit)) throw new TypeError("fieldOffset and fieldLimit must be non-negative integers");
}

/** Bounded text about `verified` for the model, with the token beside it. Throws `BudgetTooSmallError` when the status,
 *  with room for the stop marker, does not fit. */
export function describeForModel(verified: VerifiedData, options: DescribeOptions): ModelView {
  requireOptions(options);
  const head = statusLines(verified).join("\n");
  const body = verified.description === null ? [] : bodyLines(verified.description, options, verified.result.state === "fresh");
  const needed = body.length === 0 ? head.length : head.length + 1 + STOP_MARKER.length;
  if (needed > options.maxChars) throw new BudgetTooSmallError(options.maxChars, needed);
  return { text: fitted(head, body, options.maxChars), token: verified.token };
}
