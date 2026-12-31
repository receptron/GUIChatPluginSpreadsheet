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
  /** The first field shown of the first reading shown, from 0; the readings after it start from their first. */
  fieldOffset?: number;
  /** At most this many fields of each part. */
  fieldLimit?: number;
  /** The first exclusion shown of the first reading shown, from 0. */
  excludeOffset?: number;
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
  if (Array.isArray(value) && value.every((item) => typeof item === "string")) return `[${firstFew(value, 0)}]`;
  return "(not shown)";
}

/** The first few of `items` from `from`, quoted, and how many more there are. */
function firstFew(items: readonly string[], from: number): string {
  const rest = items.length - from - MAX_LISTED;
  return `${items
    .slice(from, from + MAX_LISTED)
    .map(quoted)
    .join(", ")}${rest > 0 ? `, +${rest} more` : ""}`;
}

/** `items` from `from` on, counted with the first few named. */
const listedFrom = (label: string, items: readonly string[], from: number): string[] =>
  items.length <= from ? [] : [`${label} (${items.length - from}): ${firstFew(items, from)}`];

const listed = (label: string, paths: string[]): string[] => listedFrom(label, paths, 0);

/** Only how many there are: what a page that needs the room shows of a list. */
const counted = (label: string, paths: string[]): string[] => (paths.length === 0 ? [] : [`${label} (${paths.length})`]);

const LEFT_OUT = "left out for room";

/** What may be done now, in each state: only a fresh reading is asked about (§9 step 3). */
const NEXT_STEP: Record<FreshnessState, string> = {
  fresh: "questions may be asked",
  stale: "no questions until it is recovered; confirmations shown were made before the change",
  missing: "no questions until it is recovered; confirmations shown were made before the change",
  unverified: "no questions until it is verified; confirmations shown could not be checked against the files",
  invalid: "no questions: the description cannot be used",
};

/** The status every view starts with: which dataset, its state, why, and what may be done now; the paths only counted
 *  when `compact`. */
function statusLines(verified: VerifiedData, compact: Compactness): string[] {
  const { result } = verified;
  const paths = compact.dataset ? counted : listed;
  return [
    `dataset ${quoted(verified.ref.id)} at ${quoted(verified.ref.path)}: ${result.state}`,
    ...(result.primaryMissing ? ["the primary file is missing"] : []),
    ...paths("own files changed", result.changedLocal),
    ...paths("own files not verified", result.unverifiedLocal),
    ...paths("inputs changed", result.changedInputs),
    ...paths("inputs not verified", result.unverifiedInputs),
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
  // Once each: a stored list may repeat a name, and a field's line must stay bounded so paging moves on.
  const confirmed = [...new Set(stringList(holder["confirmed"]))].filter((name) => names.includes(name));
  const inferred = names.filter((name) => holder[name] !== undefined && !confirmed.includes(name));
  return `${CONFIRMED_LABEL[state]}: ${confirmed.join(", ") || "none"}; inferred: ${inferred.join(", ") || "none"}`;
}

/** What of the metadata every page repeats is left out to leave room for a field or an exclusion. */
interface Compactness {
  /** The status's paths and the dataset's title, summary, member names and notes. */
  dataset: boolean;
  /** Each reading's settings. */
  reading: boolean;
}

const FULL: Compactness = { dataset: false, reading: false };
/** Tried in order after the full view: a page takes the first that shows something new, so following a marker never
 *  gives the same page again. */
const COMPACT_STEPS: readonly Compactness[] = [
  { dataset: true, reading: false },
  { dataset: true, reading: true },
];

interface View {
  restricted: boolean;
  state: FreshnessState;
  options: DescribeOptions;
  compact: Compactness;
}

/** The latest notes that apply to what is shown: dataset-wide ones, and when one part is asked for, only that part's. */
const shownNotes = (notes: Note[], part: string | undefined): Note[] =>
  notes.filter((note) => part === undefined || note.part === undefined || uuidKey(note.part) === uuidKey(part)).slice(-MAX_LISTED);

const noteLabel = (note: Note): string => (note.part === undefined ? `note (${note.source})` : `note (${note.source}, part ${note.part})`);

/** The title, summary and notes shown, and the names of those there are. */
interface Prose {
  texts: string[];
  notes: string[];
  names: string[];
}

function proseOf(description: DataDescription, view: View): Prose {
  const { title, summary } = description;
  const notes = shownNotes(description.notes ?? [], view.options.part);
  return {
    texts: [...(title === undefined ? [] : [`title: ${quoted(title)}`]), ...(summary === undefined ? [] : [`summary: ${quoted(summary)}`])],
    notes: notes.map((note) => `${noteLabel(note)}: ${quoted(note.text)}`),
    names: [...(title === undefined ? [] : ["title"]), ...(summary === undefined ? [] : ["summary"]), ...(notes.length === 0 ? [] : ["notes"])],
  };
}

/** The dataset-wide lines: what it is, its files and its notes; only counts and file names when restricted, and when
 *  compact, the member names counted and the title, summary and notes named as left out. */
function datasetLines(description: DataDescription, view: View): string[] {
  const members = (description.members ?? []).map((member) => member.name);
  const memberLines = (view.compact.dataset ? counted : listed)("members", members);
  const counts = [...memberLines, `inputs: ${description.inputs?.length ?? 0}`, `notes: ${description.notes?.length ?? 0}`];
  if (view.restricted) return ["values are restricted: only structure is shown", ...counts];
  const format = `format: ${quoted(description.format)}`;
  const prose = proseOf(description, view);
  if (!view.compact.dataset) return [format, ...prose.texts, ...counts, ...prose.notes];
  return [format, ...counts, ...(prose.names.length === 0 ? [] : [`${LEFT_OUT}: ${prose.names.join(", ")}`])];
}

/** The CSV dialect, one setting `table@1` defines at a time, so nothing else in it is walked. */
function csvText(csv: unknown): string {
  if (!isRecord(csv)) return "(not shown)";
  return [...TABLE1_KEYS.csv]
    .filter((key) => csv[key] !== undefined)
    .map((key) => `${key} ${shown(csv[key])}`)
    .join(" ");
}

/** The request that continues a view cut before a line, and the parts after the reading it continues. */
interface Resume {
  part: string | undefined;
  fieldOffset: number;
  excludeOffset: number;
  later: Later;
}

/** The parts after a reading: every part id, shared by all readings, and where its later ones start. */
interface Later {
  ids: readonly string[];
  from: number;
}

interface BodyLine {
  text: string;
  resume: Resume;
}

/** One reading shown: the dataset-wide one (no part) or a part's. */
interface Reading {
  part: string | undefined;
  heading: string;
  extensions: Record<string, unknown>;
  later: Later;
}

interface Start {
  field: number;
  exclude: number;
}

const FROM_FIRST: Start = { field: 0, exclude: 0 };
const NO_LATER: Later = { ids: [], from: 0 };

/** Where a cut view goes on: the exact request to make next, and the ids of the parts after it. */
function stopMarker(resume: Resume): string {
  const next = { ...(resume.part === undefined ? {} : { part: resume.part }), fieldOffset: resume.fieldOffset, excludeOffset: resume.excludeOffset };
  return `[${["stopped: more not shown", `to go on, ask for ${JSON.stringify(next)}`, ...listedFrom("later parts", resume.later.ids, resume.later.from)].join("; ")}]`;
}

const resumeAt = (reading: Reading, start: Start): Resume => ({
  part: reading.part,
  fieldOffset: start.field,
  excludeOffset: start.exclude,
  later: reading.later,
});

const resumingAt = (texts: string[], resume: Resume): BodyLine[] => texts.map((text) => ({ text, resume }));

const recordsIn = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isRecord) : []);

const windowHead = (label: string, offset: number, count: number, total: number): string =>
  `${label} ${count === 0 ? "none" : `${offset + 1}-${offset + count}`} of ${total}`;

function settingLines(table: Record<string, unknown>, view: View): string[] {
  if (view.compact.reading) return [`reading: ${LEFT_OUT}`];
  const names = view.restricted ? STRUCTURE_SETTINGS : SETTINGS.filter((name) => name !== "exclude");
  const values = names
    .filter((name) => table[name] !== undefined)
    .map((name) => `${name} ${name === "csv" ? `{ ${csvText(table[name])} }` : shown(table[name])}`);
  return [`reading: ${values.join(", ") || "none"}`, `settings ${provenance(table, SETTINGS, view.state)}`];
}

const exclusionText = (item: Record<string, unknown>, view: View): string =>
  view.restricted ? `exclude ${shown(item["range"])}` : `exclude ${shown(item["range"])} ${shown(item["reason"])} (${shown(item["source"])})`;

function fieldLine(field: Record<string, unknown>, view: View): string {
  const texts = view.restricted ? [] : FIELD_TEXTS.filter((name) => field[name] !== undefined).map((name) => `${name} ${shown(field[name])}`);
  return `field ${shown(field["column"])}: ${texts.join(", ") || "-"} | ${provenance(field, FIELD_PROPERTIES, view.state)}`;
}

const fieldWindow = (fields: Record<string, unknown>[], view: View, start: Start): Record<string, unknown>[] =>
  fields.slice(start.field, view.options.fieldLimit === undefined ? undefined : start.field + view.options.fieldLimit);

/** The fields from `start`, each line continuing at itself. */
function fieldLines(table: Record<string, unknown>, reading: Reading, view: View, start: Start): BodyLine[] {
  const fields = recordsIn(table["fields"]);
  const window = fieldWindow(fields, view, start);
  return [
    { text: windowHead("fields", start.field, window.length, fields.length), resume: resumeAt(reading, start) },
    ...window.map((field, index) => ({ text: fieldLine(field, view), resume: resumeAt(reading, { ...start, field: start.field + index }) })),
  ];
}

/** The exclusions from `start`, after the fields so a long list cannot hide them. */
function exclusionLines(table: Record<string, unknown>, reading: Reading, view: View, start: Start): BodyLine[] {
  const exclusions = recordsIn(table["exclude"]);
  if (exclusions.length === 0) return [];
  const window = exclusions.slice(start.exclude);
  return [
    { text: windowHead("exclusions", start.exclude, window.length, exclusions.length), resume: resumeAt(reading, start) },
    ...window.map((item, index) => ({ text: exclusionText(item, view), resume: resumeAt(reading, { ...start, exclude: start.exclude + index }) })),
  ];
}

/** Where a reading's fields and exclusions end, from `start`. */
const endOf = (table: Record<string, unknown>, view: View, start: Start): Start => ({
  field: start.field + fieldWindow(recordsIn(table["fields"]), view, start).length,
  exclude: Math.max(start.exclude, recordsIn(table["exclude"]).length),
});

/** A `table@1` reading and the other extensions beside it. */
function extensionLines(reading: Reading, view: View, start: Start): BodyLine[] {
  const others = Object.keys(reading.extensions).filter((id) => id !== TABLE1_ID);
  const listedOthers = others.length === 0 ? [] : [view.restricted ? `other extensions: ${others.length}` : `other extensions: ${firstFew(others, 0)}`];
  const table = reading.extensions[TABLE1_ID];
  if (!isRecord(table)) return resumingAt([`no ${TABLE1_ID} reading`, ...listedOthers], resumeAt(reading, start));
  const end = endOf(table, view, start);
  return [
    ...resumingAt(settingLines(table, view), resumeAt(reading, start)),
    ...fieldLines(table, reading, view, start),
    ...exclusionLines(table, reading, view, { ...start, field: end.field }),
    ...resumingAt(listedOthers, resumeAt(reading, end)),
  ];
}

const readingLines = (reading: Reading, view: View, start: Start): BodyLine[] => [
  { text: reading.heading, resume: resumeAt(reading, start) },
  ...extensionLines(reading, view, start),
];

const isAsked = (part: DataPart, selected: string | undefined): boolean => selected === undefined || uuidKey(part.id) === uuidKey(selected);

const partReading = (part: DataPart, view: View, later: Later): Reading => ({
  part: part.id,
  heading: view.restricted ? `part ${part.id}` : `part ${part.id} kind ${quoted(part.kind)}`,
  extensions: part.extensions,
  later,
});

/** The readings shown, in order: the dataset-wide one when no part is asked for (§4: a table read across the whole
 *  dataset), then each part asked for. */
function readingsOf(description: DataDescription, view: View): Reading[] {
  const parts = description.parts ?? [];
  const ids = parts.map((part) => part.id);
  const selected = view.options.part;
  const extensions = description.extensions ?? {};
  const wide =
    selected === undefined && Object.keys(extensions).length > 0 ? [{ part: undefined, heading: "dataset-wide", extensions, later: { ids, from: 0 } }] : [];
  const asked = parts.flatMap((part, index) => (isAsked(part, selected) ? [partReading(part, view, { ids, from: index + 1 })] : []));
  return [...wide, ...asked];
}

/** How many parts there are, and when one is asked for, the one after it, so a part shown whole still leads on. */
function partsLine(parts: DataPart[], selected: string | undefined): string {
  const index = selected === undefined ? -1 : parts.findLastIndex((part) => isAsked(part, selected));
  const next = index < 0 ? undefined : parts[index + 1];
  return next === undefined ? `parts: ${parts.length}` : `parts: ${parts.length}, next after this one: ${next.id}`;
}

function bodyLines(description: DataDescription, view: View): BodyLine[] {
  const { part, fieldOffset, excludeOffset } = view.options;
  const start: Start = { field: fieldOffset ?? 0, exclude: excludeOffset ?? 0 };
  const readings = readingsOf(description, view);
  const first = readings[0];
  const asked = first === undefined ? { part, fieldOffset: start.field, excludeOffset: start.exclude, later: NO_LATER } : resumeAt(first, start);
  const missing = part !== undefined && readings.length === 0 ? [`no part ${quoted(part)}`] : [];
  return [
    ...resumingAt([...datasetLines(description, view), partsLine(description.parts ?? [], part), ...missing], asked),
    ...readings.flatMap((reading, index) => readingLines(reading, view, index === 0 ? start : FROM_FIRST)),
  ];
}

/** How many of `lines` are kept when cut: the most whose text, with the marker naming the line after them, fits. */
const keptBeforeCut = (headLength: number, lines: BodyLine[], maxChars: number): number =>
  lines.reduce(
    (done, line, index) => ({
      length: done.length + 1 + line.text.length,
      kept: done.length < maxChars && done.length + 1 + stopMarker(line.resume).length <= maxChars ? index : done.kept,
    }),
    { length: headLength, kept: 0 },
  ).kept;

/** A view laid out at one compactness: its status, its body lines, and all of it. */
interface Layout {
  head: string;
  body: BodyLine[];
  whole: string;
}

function laidOut(verified: VerifiedData, view: View): Layout {
  const head = statusLines(verified, view.compact).join("\n");
  const body = verified.description === null ? [] : bodyLines(verified.description, view);
  return { head, body, whole: [head, ...body.map((line) => line.text)].join("\n") };
}

/** The least budget `layout` is shown in: whole, or its status with the marker for a cut before its first line. */
function leastBudget(layout: Layout): number {
  const first = layout.body[0];
  return first === undefined ? layout.whole.length : Math.min(layout.whole.length, layout.head.length + 1 + stopMarker(first.resume).length);
}

const sameResume = (a: Resume, b: Resume): boolean => a.part === b.part && a.fieldOffset === b.fieldOffset && a.excludeOffset === b.excludeOffset;

/** Whether `layout` fits `maxChars` whole, or cut where its marker asks for more than this request did. */
function goesOn(layout: Layout, maxChars: number): boolean {
  if (layout.whole.length <= maxChars) return true;
  const first = layout.body[0];
  if (first === undefined || leastBudget(layout) > maxChars) return false;
  const next = layout.body[keptBeforeCut(layout.head.length, layout.body, maxChars)];
  return next !== undefined && !sameResume(next.resume, first.resume);
}

/** `layout` whole when it fits `maxChars`; otherwise as many lines as fit with the stop marker after them. */
function fitted(layout: Layout, maxChars: number): string {
  if (layout.whole.length <= maxChars) return layout.whole;
  const kept = keptBeforeCut(layout.head.length, layout.body, maxChars);
  const next = layout.body[kept];
  if (next === undefined) return layout.whole;
  return [layout.head, ...layout.body.slice(0, kept).map((line) => line.text), stopMarker(next.resume)].join("\n");
}

const isCount = (value: unknown): boolean => value === undefined || (Number.isSafeInteger(value) && Number(value) >= 0);

function requireOptions(options: DescribeOptions): void {
  if (!Number.isSafeInteger(options.maxChars) || options.maxChars <= 0) throw new TypeError("maxChars must be a positive integer");
  if (![options.fieldOffset, options.fieldLimit, options.excludeOffset].every(isCount))
    throw new TypeError("fieldOffset, fieldLimit and excludeOffset must be non-negative integers");
  if (options.part !== undefined && typeof options.part !== "string") throw new TypeError("part must be a part id");
}

/** Bounded text about `verified` for the model, with the token beside it. The view is shown in full when that fits or
 *  goes on past where it was asked to start; otherwise with less of the metadata every page repeats. Throws
 *  `BudgetTooSmallError` when no layout fits: `needed` is the least of them, whole or cut before its first body line. */
export function describeForModel(verified: VerifiedData, options: DescribeOptions): ModelView {
  requireOptions(options);
  const base = { restricted: verified.description?.access?.modelMayReadValues === false, state: verified.result.state, options };
  const layoutAt = (compact: Compactness): Layout => laidOut(verified, { ...base, compact });
  const full = layoutAt(FULL);
  if (goesOn(full, options.maxChars)) return { text: fitted(full, options.maxChars), token: verified.token };
  const layouts = [full, ...COMPACT_STEPS.map(layoutAt)];
  const needed = Math.min(...layouts.map(leastBudget));
  if (needed > options.maxChars) throw new BudgetTooSmallError(options.maxChars, needed);
  const chosen = layouts.find((layout) => goesOn(layout, options.maxChars)) ?? layouts.find((layout) => leastBudget(layout) <= options.maxChars) ?? full;
  return { text: fitted(chosen, options.maxChars), token: verified.token };
}
