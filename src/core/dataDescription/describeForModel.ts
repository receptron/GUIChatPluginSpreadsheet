// What the model is shown about a dataset (Revision 25, §9 steps 3 and 7, §8): bounded text, freshness first, then the
// reading and what in it is inferred or confirmed. Strings from the description are quoted and cut, so none can pass for
// a line of this text; a restricted description shows only structure. Pure.

import { isRecord } from "./checks.js";
import { BudgetTooSmallError } from "./errors.js";
import type { FreshnessState } from "./freshness.js";
import { uuidKey } from "./guards.js";
import type { VerifiedData } from "./readVerified.js";
import { TABLE1_ID, TABLE1_KEYS } from "./table1.js";
import type { DataDescription, DataPart, Note } from "./types.js";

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

/** Longest a string from the description is shown, before it is cut; also the most characters its escaped form takes. */
const MAX_VALUE_CHARS = 200;
const ELLIPSIS = "…";
/** Paths listed for each kind of warning before the rest are counted. */
const MAX_LISTED = 3;
const STOP_MARKER = "[stopped: more not shown; ask for a part or a later fieldOffset]";
const SETTINGS = ["sheet", "range", "headerRows", "csv", "exclude", "missingValues"] as const;
const FIELD_PROPERTIES = ["column", "role", "type", "unit", "header", "description"] as const;
const FIELD_TEXTS = ["role", "type", "unit", "header", "description"] as const;
const STRUCTURE_SETTINGS = ["range", "headerRows"] as const;
/** Characters that end a line for some reader but that `JSON.stringify` leaves as they are. */
const LINE_BREAKS = /[\u0085\u2028\u2029]/g;

/** `text`, cut to the length a string from a description is shown at. */
export const cut = (text: string): string => (text.length > MAX_VALUE_CHARS ? `${text.slice(0, MAX_VALUE_CHARS)}…` : text);

const escaped = (character: string): string =>
  JSON.stringify(character)
    .slice(1, -1)
    .replace(LINE_BREAKS, (lineBreak) => `\\u${lineBreak.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** A string from outside this module as shown: quoted, every line break escaped so it stays on its line, and cut where
 *  its escaped form reaches `MAX_VALUE_CHARS`, since escaping can make each character several. */
function quoted(text: string): string {
  const pieces: string[] = [];
  const shownUnits = Array.from(text.slice(0, MAX_VALUE_CHARS)).reduce(
    (done, character) => {
      if (done.full) return done;
      const piece = escaped(character);
      if (done.chars + piece.length > MAX_VALUE_CHARS) return { ...done, full: true };
      pieces.push(piece);
      return { chars: done.chars + piece.length, units: done.units + character.length, full: false };
    },
    { chars: 0, units: 0, full: false },
  ).units;
  return `"${pieces.join("")}${shownUnits < text.length ? ELLIPSIS : ""}"`;
}

/** A setting's value: text quoted, numbers and booleans as they are, a list of texts item by item; nothing else is walked. */
function shown(value: unknown): string {
  if (typeof value === "string") return quoted(value);
  if (typeof value === "number" || typeof value === "boolean" || value === null) return String(value);
  if (Array.isArray(value) && value.every((item) => typeof item === "string"))
    return `[${value.slice(0, MAX_LISTED).map(quoted).join(", ")}${value.length > MAX_LISTED ? `, +${value.length - MAX_LISTED} more` : ""}]`;
  return "(not shown)";
}

const listed = (label: string, paths: string[]): string[] => {
  if (paths.length === 0) return [];
  const more = paths.length > MAX_LISTED ? `, +${paths.length - MAX_LISTED} more` : "";
  return [`${label} (${paths.length}): ${paths.slice(0, MAX_LISTED).map(quoted).join(", ")}${more}`];
};

/** What may be done now, in each state: only a fresh reading is asked about (§9 step 3). */
const NEXT_STEP: Record<FreshnessState, string> = {
  fresh: "questions may be asked",
  stale: "no questions until it is recovered; confirmations shown were made before the change",
  missing: "no questions until it is recovered; confirmations shown were made before the change",
  unverified: "no questions until it is verified; confirmations shown could not be checked against the files",
  invalid: "no questions: the description cannot be used",
};

/** The status every view starts with: which dataset, its state, why, and what may be done now. */
function statusLines(verified: VerifiedData): string[] {
  const { result } = verified;
  return [
    `dataset ${quoted(verified.ref.id)} at ${quoted(verified.ref.path)}: ${result.state}`,
    ...(result.primaryMissing ? ["the primary file is missing"] : []),
    ...listed("own files changed", result.changedLocal),
    ...listed("own files not verified", result.unverifiedLocal),
    ...listed("inputs changed", result.changedInputs),
    ...listed("inputs not verified", result.unverifiedInputs),
    verified.description === null ? "the description cannot be used" : NEXT_STEP[result.state],
  ];
}

const CONFIRMED_LABEL: Record<FreshnessState, string> = {
  fresh: "confirmed",
  stale: "confirmed before the change",
  missing: "confirmed before the change",
  unverified: "confirmed, not checked now",
  invalid: "confirmed",
};

const stringList = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

/** Which of `names` the holder confirmed, and which it holds without confirmation. */
function provenance(holder: Record<string, unknown>, names: readonly string[], state: FreshnessState): string {
  const confirmed = stringList(holder["confirmed"]).filter((name) => names.includes(name));
  const inferred = names.filter((name) => holder[name] !== undefined && !confirmed.includes(name));
  return `${CONFIRMED_LABEL[state]}: ${confirmed.join(", ") || "none"}; inferred: ${inferred.join(", ") || "none"}`;
}

interface View {
  restricted: boolean;
  state: FreshnessState;
  options: DescribeOptions;
}

/** The latest notes that apply to what is shown: dataset-wide ones, and when one part is asked for, only that part's. */
const shownNotes = (notes: Note[], part: string | undefined): Note[] =>
  notes.filter((note) => part === undefined || note.part === undefined || uuidKey(note.part) === uuidKey(part)).slice(-MAX_LISTED);

const noteLabel = (note: Note): string => (note.part === undefined ? `note (${note.source})` : `note (${note.source}, part ${note.part})`);

/** The dataset-wide lines: what it is, its files and its notes; only counts and file names when restricted. */
function datasetLines(description: DataDescription, view: View): string[] {
  const { restricted } = view;
  const members = (description.members ?? []).map((member) => member.name);
  const counts = [...listed("members", members), `inputs: ${description.inputs?.length ?? 0}`, `notes: ${description.notes?.length ?? 0}`];
  if (restricted) return ["values are restricted: only structure is shown", ...counts];
  const texts = [
    `format: ${quoted(description.format)}`,
    ...(description.title === undefined ? [] : [`title: ${quoted(description.title)}`]),
    ...(description.summary === undefined ? [] : [`summary: ${quoted(description.summary)}`]),
  ];
  const notes = shownNotes(description.notes ?? [], view.options.part).map((note) => `${noteLabel(note)}: ${quoted(note.text)}`);
  return [...texts, ...counts, ...notes];
}

/** The CSV dialect, one setting `table@1` defines at a time, so nothing else in it is walked. */
function csvText(csv: unknown): string {
  if (!isRecord(csv)) return "(not shown)";
  return [...TABLE1_KEYS.csv]
    .filter((key) => csv[key] !== undefined)
    .map((key) => `${key} ${shown(csv[key])}`)
    .join(" ");
}

function settingLines(table: Record<string, unknown>, view: View): string[] {
  const names = view.restricted ? STRUCTURE_SETTINGS : SETTINGS.filter((name) => name !== "exclude");
  const values = names
    .filter((name) => table[name] !== undefined)
    .map((name) => `${name} ${name === "csv" ? `{ ${csvText(table[name])} }` : shown(table[name])}`);
  const exclusions = (Array.isArray(table["exclude"]) ? table["exclude"].filter(isRecord) : []).map((item) =>
    view.restricted ? `exclude ${shown(item["range"])}` : `exclude ${shown(item["range"])} ${shown(item["reason"])} (${shown(item["source"])})`,
  );
  return [`reading: ${values.join(", ") || "none"}`, `settings ${provenance(table, SETTINGS, view.state)}`, ...exclusions];
}

function fieldLine(field: Record<string, unknown>, view: View): string {
  const texts = view.restricted ? [] : FIELD_TEXTS.filter((name) => field[name] !== undefined).map((name) => `${name} ${shown(field[name])}`);
  return `field ${shown(field["column"])}: ${texts.join(", ") || "-"} | ${provenance(field, FIELD_PROPERTIES, view.state)}`;
}

function fieldLines(table: Record<string, unknown>, view: View): string[] {
  const fields = Array.isArray(table["fields"]) ? table["fields"].filter(isRecord) : [];
  const offset = view.options.fieldOffset ?? 0;
  const limit = view.options.fieldLimit;
  const window = fields.slice(offset, limit === undefined ? undefined : offset + limit);
  const head = `fields ${window.length === 0 ? "none" : `${offset + 1}-${offset + window.length}`} of ${fields.length}`;
  return [head, ...window.map((field) => fieldLine(field, view))];
}

/** A `table@1` reading and the other extensions beside it. */
function extensionLines(extensions: Record<string, unknown>, view: View): string[] {
  const others = Object.keys(extensions).filter((id) => id !== TABLE1_ID);
  const listedOthers =
    others.length === 0 ? [] : [view.restricted ? `other extensions: ${others.length}` : `other extensions: ${others.map(quoted).join(", ")}`];
  const table = extensions[TABLE1_ID];
  if (!isRecord(table)) return [`no ${TABLE1_ID} reading`, ...listedOthers];
  return [...settingLines(table, view), ...fieldLines(table, view), ...listedOthers];
}

const partLines = (part: DataPart, view: View): string[] => [
  view.restricted ? `part ${part.id}` : `part ${part.id} kind ${quoted(part.kind)}`,
  ...extensionLines(part.extensions, view),
];

/** The dataset-wide reading, when the description has one (§4: a table read across the whole dataset). */
const datasetWideLines = (description: DataDescription, view: View): string[] =>
  description.extensions === undefined || Object.keys(description.extensions).length === 0
    ? []
    : ["dataset-wide", ...extensionLines(description.extensions, view)];

function bodyLines(description: DataDescription, view: View): string[] {
  const selected = view.options.part;
  const parts = (description.parts ?? []).filter((part) => selected === undefined || uuidKey(part.id) === uuidKey(selected));
  const missing = selected !== undefined && parts.length === 0 ? [`no part ${quoted(selected)}`] : [];
  const wide = selected === undefined ? datasetWideLines(description, view) : [];
  return [
    ...datasetLines(description, view),
    ...wide,
    `parts: ${description.parts?.length ?? 0}`,
    ...missing,
    ...parts.flatMap((part) => partLines(part, view)),
  ];
}

/** All of `lines` after `head` when they fit `maxChars`; otherwise as many as fit with room left for the stop marker. */
function fitted(head: string, lines: string[], maxChars: number): string {
  const whole = [head, ...lines].join("\n");
  if (whole.length <= maxChars) return whole;
  const room = maxChars - STOP_MARKER.length - 1;
  const kept = lines.reduce(
    (done, line) => {
      const next = `${done.text}\n${line}`;
      return done.full || next.length > room ? { text: done.text, full: true } : { text: next, full: false };
    },
    { text: head, full: false },
  );
  return `${kept.text}\n${STOP_MARKER}`;
}

const isCount = (value: unknown): boolean => value === undefined || (Number.isSafeInteger(value) && Number(value) >= 0);

function requireOptions(options: DescribeOptions): void {
  if (!Number.isSafeInteger(options.maxChars) || options.maxChars <= 0) throw new TypeError("maxChars must be a positive integer");
  if (!isCount(options.fieldOffset) || !isCount(options.fieldLimit)) throw new TypeError("fieldOffset and fieldLimit must be non-negative integers");
  if (options.part !== undefined && typeof options.part !== "string") throw new TypeError("part must be a part id");
}

/** Bounded text about `verified` for the model, with the token beside it. Throws `BudgetTooSmallError` when the status
 *  does not fit, or the view is cut and the status with the stop marker does not fit. */
export function describeForModel(verified: VerifiedData, options: DescribeOptions): ModelView {
  requireOptions(options);
  const head = statusLines(verified).join("\n");
  const view: View = { restricted: verified.description?.access?.modelMayReadValues === false, state: verified.result.state, options };
  const body = verified.description === null ? [] : bodyLines(verified.description, view);
  const whole = [head, ...body].join("\n").length;
  const needed = Math.min(whole, head.length + 1 + STOP_MARKER.length);
  if (needed > options.maxChars) throw new BudgetTooSmallError(options.maxChars, needed);
  return { text: fitted(head, body, options.maxChars), token: verified.token };
}
