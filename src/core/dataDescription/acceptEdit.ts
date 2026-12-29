// What `accept` writes (Revision 25, §5 lines 71–74 and 85): a reading rebuilt from the bytes replaces the stored one,
// while everything the rebuilt reading does not own is kept, and nothing unknown is lost without a decision. Pure.

import { isRecord, sameValue } from "./checks.js";
import { applyConfirm, changeProblem, type ConfirmChange } from "./confirmEdit.js";
import { descriptionProblem, extensionFamily, isDataDescription, uuidKey } from "./guards.js";
import { matchesEach, TooManyToMatchError } from "./itemMatching.js";
import { keptProblem, setsValues } from "./keepConfirmed.js";
import { sameSnapshot } from "./observe.js";
import { readsUncheckedCells, TABLE1_ID, TABLE1_KEYS } from "./table1.js";
import type { DataDescription, DataPart, Member, Snapshot } from "./types.js";

/** Why accept refuses a reading naming cells nothing checked: §7 has it refuse one whose cells the bytes lack. */
export const UNCHECKED_CELLS = `its ${TABLE1_ID} reading names cells that cannot be checked yet (a sheet, or a file other than CSV or TSV)`;

/** A member of the rebuilt reading: its snapshot comes from `derivedFrom`. */
export type RebuiltMember = Omit<Member, "describes"> & Record<string, unknown>;

/** What a rebuilt reading sets; the rest of the description is kept. */
export interface Rebuilt {
  format: string;
  members?: RebuiltMember[];
  parts?: DataPart[];
  extensions?: Record<string, unknown>;
  requires?: string[];
}

/** What the files were when the reading was derived and the user was shown the operation (§5 line 68). */
export interface DerivedFrom {
  describes: Snapshot;
  /** Each member the rebuilt reading lists, as `readFiles` read it. */
  members: { name: string; describes: Snapshot }[];
  /** Each stored member the rebuilt reading drops, as it was observed: `null` when it was absent. */
  discarded: { name: string; describes: Snapshot | null }[];
}

export interface AcceptContext {
  /** Whether `readVerified` found its inputs changed. */
  inputsChanged: boolean;
  detachInputs: boolean;
  /** Whether the user agreed to lose content this writer does not know; replacing it, or unknown meaning, still blocks. */
  dropUnknown: boolean;
  /** The settings and field properties the user answered, recorded as confirmed on the accepted reading. */
  answer?: ConfirmChange;
  /** The confirmations the caller established are re-derived unchanged from the same cells, kept on the accepted reading. */
  keepConfirmed?: ConfirmChange;
  /** Whether the caller checks the accepted reading's cells against the bytes; without that, one naming cells only a
   *  check could show is refused here, in its place among the other reasons. */
  cellsChecked?: boolean;
}

export type AcceptResult = { accepted: DataDescription } | { refused: string } | { problem: string };

const KNOWN_EXTENSIONS: ReadonlySet<string> = new Set([TABLE1_ID]);
const NOTHING_KNOWN: ReadonlySet<string> = new Set();
const PART_KEYS: ReadonlySet<string> = new Set(["id", "kind", "requires", "extensions", "annotations"]);
const MEMBER_KEYS: ReadonlySet<string> = new Set(["name", "role", "describes"]);
const SNAPSHOT_KEYS: ReadonlySet<string> = new Set(["sha256", "bytes"]);

const unknownEntries = (value: unknown, known: ReadonlySet<string>): [string, unknown][] =>
  isRecord(value) ? Object.entries(value).filter(([key]) => !known.has(key)) : [];

/** Whether `candidate` holds every one of `entries` with an equal value. */
const holdsAll = (candidate: unknown, entries: [string, unknown][]): boolean =>
  isRecord(candidate) && entries.every(([key, value]) => Object.hasOwn(candidate, key) && sameValue(candidate[key], value));

const itemsOf = (items: unknown): unknown[] => (Array.isArray(items) ? items : []);

const unknownOfItems = (items: unknown, known: ReadonlySet<string>): [string, unknown][][] =>
  itemsOf(items)
    .map((item) => unknownEntries(item, known))
    .filter((entries) => entries.length > 0);

/** Whether each stored item carrying unknown properties has a rebuilt item of its own holding them all. */
const keepsItems = (stored: unknown, rebuilt: unknown, known: ReadonlySet<string>): boolean =>
  matchesEach(unknownOfItems(stored, known), itemsOf(rebuilt), holdsAll);

/** Whether, with item content lost, some rebuilt item holds content under the stored items' unknown keys that is not part
 *  of one stored item of its own: what is not dropped must be what one stored item held, not values recombined or reused.
 *  With nothing lost, the rebuilt items are kept as given. */
function replacesItems(stored: unknown, rebuilt: unknown, known: ReadonlySet<string>): boolean {
  if (keepsItems(stored, rebuilt, known)) return false;
  const held = unknownOfItems(stored, known);
  const keys = new Set(held.flatMap((entries) => entries.map(([key]) => key)));
  const carried = unknownOfItems(rebuilt, known)
    .map((entries) => entries.filter(([key]) => keys.has(key)))
    .filter((entries) => entries.length > 0);
  return !matchesEach(
    carried,
    held.map((entries) => Object.fromEntries(entries)),
    holdsAll,
  );
}

/** Whether everything the stored `table@1` holds that `table@1` does not define is still in the rebuilt one. */
export function keepsUnknownTable(stored: unknown, rebuilt: unknown): boolean {
  if (!isRecord(stored)) return true;
  const target = isRecord(rebuilt) ? rebuilt : {};
  const csvEntries = unknownEntries(stored["csv"], TABLE1_KEYS.csv);
  return (
    holdsAll(target, unknownEntries(stored, TABLE1_KEYS.table)) &&
    (csvEntries.length === 0 || holdsAll(target["csv"], csvEntries)) &&
    keepsItems(stored["fields"], target["fields"], TABLE1_KEYS.field) &&
    keepsItems(stored["exclude"], target["exclude"], TABLE1_KEYS.exclusion)
  );
}

/** Whether `rebuilt` gives another value for something `stored` holds outside `known`: content this writer does not know. */
const replacesUnknown = (stored: unknown, rebuilt: unknown, known: ReadonlySet<string>): boolean =>
  isRecord(rebuilt) && unknownEntries(stored, known).some(([key, value]) => Object.hasOwn(rebuilt, key) && !sameValue(rebuilt[key], value));

/** Whether the rebuilt `table@1` gives content the stored one holds and `table@1` does not define a different value. */
function replacesUnknownTable(stored: unknown, rebuilt: unknown): boolean {
  if (!isRecord(stored) || !isRecord(rebuilt)) return false;
  return (
    replacesUnknown(stored, rebuilt, TABLE1_KEYS.table) ||
    replacesUnknown(stored["csv"], rebuilt["csv"], TABLE1_KEYS.csv) ||
    replacesItems(stored["fields"], rebuilt["fields"], TABLE1_KEYS.field) ||
    replacesItems(stored["exclude"], rebuilt["exclude"], TABLE1_KEYS.exclusion)
  );
}

const tableOf = (extensions: unknown): unknown => (isRecord(extensions) ? extensions[TABLE1_ID] : undefined);

/** Whether a stored part holds anything `accept` would lose by removing it. */
function carriesUnknown(part: DataPart): boolean {
  const others = Object.keys(part.extensions).filter((id) => id !== TABLE1_ID);
  const annotated = part.annotations !== undefined && Object.keys(part.annotations).length > 0;
  return others.length > 0 || annotated || unknownEntries(part, PART_KEYS).length > 0 || !keepsUnknownTable(tableOf(part.extensions), undefined);
}

/** Whether keeping `stored` as `rebuilt` would give content this writer does not know a different value. */
const replacesInKeptPart = (stored: DataPart, rebuilt: DataPart): boolean =>
  replacesUnknown(stored, rebuilt, PART_KEYS) ||
  replacesUnknown(stored.extensions, rebuilt.extensions, KNOWN_EXTENSIONS) ||
  replacesUnknown(stored.annotations, rebuilt.annotations, NOTHING_KNOWN) ||
  replacesUnknownTable(tableOf(stored.extensions), tableOf(rebuilt.extensions));

const withoutKey = (value: Record<string, unknown>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(value).filter(([name]) => name !== key));

const withoutTable = (extensions: unknown): Record<string, unknown> => (isRecord(extensions) ? withoutKey(extensions, TABLE1_ID) : {});

/** `confirmed` removed from a table and its fields: no confirmation survives a rebuilt reading in this step. */
function unconfirmed(table: unknown): unknown {
  if (!isRecord(table)) return table;
  const rest = withoutKey(table, "confirmed");
  return Array.isArray(rest["fields"]) ? { ...rest, fields: rest["fields"].map((field) => (isRecord(field) ? withoutKey(field, "confirmed") : field)) } : rest;
}

/** The stored extensions other than `table@1`, then the rebuilt ones (equal where both hold one), with `table@1` unconfirmed. */
function mergedExtensions(stored: unknown, rebuilt: Record<string, unknown> | undefined): Record<string, unknown> {
  const merged = { ...withoutTable(stored), ...rebuilt };
  return TABLE1_ID in merged ? { ...merged, [TABLE1_ID]: unconfirmed(merged[TABLE1_ID]) } : merged;
}

/** A kept part keeps what it held; `requires` and the reading come from the rebuilt part alone. */
function mergedPart(stored: DataPart | undefined, rebuilt: DataPart): Record<string, unknown> {
  const base = stored === undefined ? {} : withoutKey({ ...stored }, "requires");
  const annotations = { ...stored?.annotations, ...rebuilt.annotations };
  const part = { ...base, ...rebuilt, extensions: mergedExtensions(stored?.extensions, rebuilt.extensions) };
  return Object.keys(annotations).length > 0 ? { ...part, annotations } : part;
}

/** Each item of `items` under its key, the first kept when two share one; built once per list, which is never changed,
 *  so a lookup per rebuilt part or member does not scan the whole list again. */
function indexedBy<T>(cache: WeakMap<readonly T[], Map<string, T>>, items: readonly T[], keyOf: (item: T) => string): Map<string, T> {
  const known = cache.get(items);
  if (known !== undefined) return known;
  const index = new Map<string, T>();
  items.forEach((item) => {
    const key = keyOf(item);
    if (!index.has(key)) index.set(key, item);
  });
  cache.set(items, index);
  return index;
}

const PARTS_BY_ID = new WeakMap<readonly DataPart[], Map<string, DataPart>>();
const MEMBERS_BY_NAME = new WeakMap<readonly Member[], Map<string, Member>>();
const DISCARDED_BY_NAME = new WeakMap<readonly DerivedFrom["discarded"][number][], Map<string, DerivedFrom["discarded"][number]>>();
const SNAPSHOTS_BY_NAME = new WeakMap<readonly DerivedFrom["members"][number][], Map<string, DerivedFrom["members"][number]>>();

const partById = (parts: readonly DataPart[] | undefined, id: string): DataPart | undefined =>
  indexedBy(PARTS_BY_ID, parts ?? [], (part) => uuidKey(part.id)).get(uuidKey(id));

const storedPart = (stored: DataDescription, id: string): DataPart | undefined => partById(stored.parts, id);

const keptPart = (stored: DataDescription, rebuilt: DataPart[], test: (kept: DataPart, part: DataPart) => boolean): DataPart | undefined =>
  rebuilt.find((part) => {
    const kept = storedPart(stored, part.id);
    return kept !== undefined && test(kept, part);
  });

/** What removing or rebuilding the parts would lose that this writer does not know, or null. */
function partsLoss(stored: DataDescription, rebuilt: DataPart[]): string | null {
  const rebuiltIds = new Set(rebuilt.map((item) => uuidKey(item.id)));
  const removed = (stored.parts ?? []).filter((part) => !rebuiltIds.has(uuidKey(part.id)));
  const carrying = removed.find(carriesUnknown);
  if (carrying !== undefined) return `part ${carrying.id} would be removed with content this writer does not know`;
  const losing = keptPart(stored, rebuilt, (kept, part) => !keepsUnknownTable(tableOf(kept.extensions), tableOf(part.extensions)));
  return losing === undefined ? null : `part ${losing.id} would lose ${TABLE1_ID} content this writer does not know`;
}

function partsReplacement(stored: DataDescription, rebuilt: DataPart[]): string | null {
  const replacing = keptPart(stored, rebuilt, replacesInKeptPart);
  return replacing === undefined ? null : `part ${replacing.id} would have content this writer does not know replaced`;
}

const storedMember = (stored: DataDescription, name: string): Member | undefined =>
  indexedBy(MEMBERS_BY_NAME, stored.members ?? [], (member) => member.name).get(name);

function membersLoss(stored: DataDescription, rebuilt: RebuiltMember[]): string | null {
  const rebuiltNames = new Set(rebuilt.map((item) => item.name));
  const removed = (stored.members ?? []).filter((member) => !rebuiltNames.has(member.name));
  const carrying = removed.find((member) => unknownEntries(member, MEMBER_KEYS).length > 0 || unknownEntries(member.describes, SNAPSHOT_KEYS).length > 0);
  return carrying === undefined ? null : `member ${carrying.name} would be removed with content this writer does not know`;
}

function membersReplacement(stored: DataDescription, rebuilt: RebuiltMember[]): string | null {
  const replacing = rebuilt.find((member) => replacesUnknown(storedMember(stored, member.name), member, MEMBER_KEYS));
  return replacing === undefined ? null : `member ${replacing.name} would have content this writer does not know replaced`;
}

/** Whether a stored snapshot holding more than the hash and size would be replaced by one for other bytes. */
const replacesSnapshot = (stored: Snapshot | undefined, derived: Snapshot): boolean =>
  stored !== undefined && !sameSnapshot(stored, derived) && unknownEntries(stored, SNAPSHOT_KEYS).length > 0;

function snapshotsLoss(stored: DataDescription, derivedFrom: DerivedFrom): string | null {
  if (replacesSnapshot(stored.describes, derivedFrom.describes)) return "the primary's snapshot holds content this writer does not know, and its bytes changed";
  const member = derivedFrom.members.find((item) => replacesSnapshot(storedMember(stored, item.name)?.describes, item.describes));
  return member === undefined ? null : `member ${member.name}'s snapshot holds content this writer does not know, and its bytes changed`;
}

const datasetReplacement = (stored: DataDescription, rebuilt: Rebuilt): string | null =>
  replacesUnknown(stored.extensions, rebuilt.extensions, KNOWN_EXTENSIONS) || replacesUnknownTable(tableOf(stored.extensions), tableOf(rebuilt.extensions))
    ? "dataset-wide content this writer does not know would be replaced"
    : null;

function datasetLoss(stored: DataDescription, rebuilt: Rebuilt): string | null {
  return keepsUnknownTable(tableOf(stored.extensions), tableOf(rebuilt.extensions))
    ? null
    : `the dataset-wide reading would lose ${TABLE1_ID} content this writer does not know`;
}

/** The stored snapshot when it still describes these bytes (keeping what else it holds), otherwise the derived one. */
const keptSnapshot = (stored: Snapshot | undefined, derived: Snapshot): Snapshot => (stored !== undefined && sameSnapshot(stored, derived) ? stored : derived);

function mergedMembers(stored: DataDescription, rebuilt: RebuiltMember[], derivedFrom: DerivedFrom): Member[] {
  return rebuilt.map((member) => {
    const derived = indexedBy(SNAPSHOTS_BY_NAME, derivedFrom.members, (item) => item.name).get(member.name)?.describes;
    if (derived === undefined) throw new Error(`no snapshot for member ${member.name}`);
    const kept = storedMember(stored, member.name);
    return { ...kept, ...member, describes: keptSnapshot(kept?.describes, derived) };
  });
}

const sortedNames = (items: { name: string }[]): string[] => items.map((item) => item.name).sort();

/** Why `derivedFrom` does not give exactly one snapshot per rebuilt member, with discarded members kept apart, or null;
 *  also refuses a rebuilt reading listing a part twice, before any part is compared with the stored one. */
export function derivedProblem(rebuilt: Rebuilt, derivedFrom: DerivedFrom): string | null {
  const partIds = (rebuilt.parts ?? []).map((part) => uuidKey(part.id));
  if (new Set(partIds).size !== partIds.length) return "the rebuilt reading lists a part twice";
  const listed = sortedNames(rebuilt.members ?? []);
  if (new Set(listed).size !== listed.length) return "the rebuilt reading lists a member twice";
  const snapshots = [derivedFrom.describes, ...derivedFrom.members.map((item) => item.describes), ...derivedFrom.discarded.map((item) => item.describes)];
  if (snapshots.some((snapshot) => unknownEntries(snapshot, SNAPSHOT_KEYS).length > 0))
    return "a derivedFrom snapshot holds only sha256 and bytes, as readFiles gives";
  return sameValue(listed, sortedNames(derivedFrom.members)) ? null : "derivedFrom must give a snapshot for exactly the members the rebuilt reading lists";
}

/** Why `derivedFrom.discarded` is not exactly the stored members the rebuilt reading drops, or null. */
export function discardedProblem(stored: DataDescription, rebuilt: Rebuilt, derivedFrom: DerivedFrom): string | null {
  const kept = new Set((rebuilt.members ?? []).map((item) => item.name));
  const dropped = (stored.members ?? []).filter((member) => !kept.has(member.name));
  return sameValue(sortedNames(dropped), sortedNames(derivedFrom.discarded))
    ? null
    : "derivedFrom.discarded must name exactly the stored members the rebuilt reading drops";
}

const requiredIds = (stored: DataDescription, rebuilt: Rebuilt): string[] =>
  [stored, rebuilt, ...(stored.parts ?? []), ...(rebuilt.parts ?? [])].flatMap((location) => location.requires ?? []);

const KNOWN_NAMES: ReadonlySet<string> = new Set([...KNOWN_EXTENSIONS].map(extensionFamily));

/** An extension, stored (and so kept) or rebuilt, that is another version of one this writer knows (§7: a move to `table@2` replaces
 *  `table@1`): reading it needs that version, whether or not `requires` says so. */
const otherVersion = (stored: DataDescription, rebuilt: Rebuilt): string | undefined =>
  [stored, rebuilt, ...(stored.parts ?? []), ...(rebuilt.parts ?? [])]
    .map((location) => location.extensions)
    .flatMap((extensions) => Object.keys(extensions ?? {}))
    .find((id) => KNOWN_NAMES.has(extensionFamily(id)) && !KNOWN_EXTENSIONS.has(id));

function requiresRefusal(stored: DataDescription, rebuilt: Rebuilt): string | null {
  const unknown = requiredIds(stored, rebuilt).find((id) => !KNOWN_EXTENSIONS.has(id)) ?? otherVersion(stored, rebuilt);
  return unknown === undefined ? null : `it requires ${unknown}, which this writer does not know`;
}

/** Whether `derivedFrom` names the stored files, with the stored snapshots, and drops none. */
export function sameFiles(stored: DataDescription, derivedFrom: DerivedFrom): boolean {
  const members = stored.members ?? [];
  const matches = (item: { name: string; describes: Snapshot }): boolean => {
    const member = storedMember(stored, item.name);
    return member !== undefined && sameSnapshot(member.describes, item.describes);
  };
  return sameSnapshot(stored.describes, derivedFrom.describes) && members.length === derivedFrom.members.length && derivedFrom.members.every(matches);
}

/** Whether a file the stored description lists is no longer as it records: the primary, a kept member, or a dropped one.
 *  Decided on `derivedFrom`, which the final check holds the files to, so it agrees with what is written. */
function ownFilesChanged(stored: DataDescription, derivedFrom: DerivedFrom): boolean {
  const observed = (name: string): Snapshot | null | undefined =>
    indexedBy(SNAPSHOTS_BY_NAME, derivedFrom.members, (item) => item.name).get(name)?.describes ??
    indexedBy(DISCARDED_BY_NAME, derivedFrom.discarded, (item) => item.name).get(name)?.describes;
  return (
    !sameSnapshot(stored.describes, derivedFrom.describes) ||
    (stored.members ?? []).some((member) => {
      const now = observed(member.name);
      return now === null || now === undefined || !sameSnapshot(member.describes, now);
    })
  );
}

const NEEDS_DROP = "dropping it needs dropUnknown";

const INPUT_KEYS: ReadonlySet<string> = new Set(["ref", "describes", "interpretation"]);
const REF_KEYS: ReadonlySet<string> = new Set(["id", "path"]);

const inputCarriesUnknown = (input: unknown): boolean =>
  isRecord(input) &&
  (unknownEntries(input, INPUT_KEYS).length > 0 ||
    unknownEntries(input["ref"], REF_KEYS).length > 0 ||
    unknownEntries(input["describes"], SNAPSHOT_KEYS).length > 0);

/** Whether the inputs stay (§5 lines 74 and 79–83): kept on a fresh dataset whose files are unchanged; otherwise detached
 *  only by the user, and with content this writer does not know only when the user also agreed to drop it. One whose own files are unchanged but whose inputs
 *  changed is recomputed, whatever the call proposes. */
function inputsKept(stored: DataDescription, derivedFrom: DerivedFrom, context: AcceptContext): boolean | { refused: string } {
  if ((stored.inputs ?? []).length === 0) return true;
  if (context.inputsChanged && !ownFilesChanged(stored, derivedFrom))
    return { refused: "only its inputs changed: publish a recomputed result as a new dataset instead" };
  if (sameFiles(stored, derivedFrom)) return true;
  if (!context.detachInputs) return { refused: "it is made from inputs and its files or membership changed: detaching them needs detachInputs" };
  return !context.dropUnknown && (stored.inputs ?? []).some(inputCarriesUnknown)
    ? { refused: `an input holds content this writer does not know, which detaching would remove: ${NEEDS_DROP}` }
    : false;
}

const OWNED_KEYS = new Set(["format", "describes", "interpretation", "members", "parts", "extensions", "requires", "inputs"]);

function assemble(stored: DataDescription, rebuilt: Rebuilt, derivedFrom: DerivedFrom, keepInputs: boolean, interpretation: string): unknown {
  const extensions = mergedExtensions(stored.extensions, rebuilt.extensions);
  const members = mergedMembers(stored, rebuilt.members ?? [], derivedFrom);
  return {
    ...Object.fromEntries(Object.entries(stored).filter(([key]) => !OWNED_KEYS.has(key))),
    format: rebuilt.format,
    describes: keptSnapshot(stored.describes, derivedFrom.describes),
    interpretation,
    ...(members.length > 0 ? { members } : {}),
    ...(rebuilt.parts === undefined ? {} : { parts: rebuilt.parts.map((part) => mergedPart(storedPart(stored, part.id), part)) }),
    ...(Object.keys(extensions).length > 0 ? { extensions } : {}),
    ...(rebuilt.requires === undefined ? {} : { requires: rebuilt.requires }),
    ...(keepInputs && stored.inputs !== undefined ? { inputs: stored.inputs } : {}),
  };
}

const lossOf = (stored: DataDescription, rebuilt: Rebuilt, derivedFrom: DerivedFrom): string | null =>
  partsLoss(stored, rebuilt.parts ?? []) ?? membersLoss(stored, rebuilt.members ?? []) ?? datasetLoss(stored, rebuilt) ?? snapshotsLoss(stored, derivedFrom);

/** Unknown meaning and replaced content always block; lost content blocks unless the user agreed to drop it. */
function refusalOf(stored: DataDescription, rebuilt: Rebuilt, derivedFrom: DerivedFrom, dropUnknown: boolean): string | null {
  const blocking =
    requiresRefusal(stored, rebuilt) ??
    partsReplacement(stored, rebuilt.parts ?? []) ??
    membersReplacement(stored, rebuilt.members ?? []) ??
    datasetReplacement(stored, rebuilt);
  if (blocking !== null || dropUnknown) return blocking;
  const loss = lossOf(stored, rebuilt, derivedFrom);
  return loss === null ? null : `${loss}: ${NEEDS_DROP}`;
}

/** Settings whose absence is itself what the user can confirm: no exclusions, no missing-value texts. */
const ABSENCE_IS_A_READING: ReadonlySet<string> = new Set(["exclude", "missingValues"]);

/** A setting the answer names that the accepted reading of its part does not hold, as a problem, or null. */
function absentSetting(accepted: DataDescription, answer: ConfirmChange): string | null {
  const missing = answer.parts.flatMap((item) => {
    const table = tableOf(partById(accepted.parts, item.part)?.extensions);
    return (item.settings ?? [])
      .filter((setting) => !ABSENCE_IS_A_READING.has(setting) && !(isRecord(table) && table[setting] !== undefined))
      .map((setting) => `part ${item.part} has no ${setting} to confirm`);
  });
  return missing[0] ?? null;
}

/** The accepted reading with the user's answer recorded as confirmed, or why the answer does not fit it. */
function withAnswer(accepted: DataDescription, answer: ConfirmChange | undefined): AcceptResult {
  if (answer === undefined) return { accepted };
  const malformed = changeProblem(answer);
  if (malformed !== null) return { problem: `the answer does not fit the rebuilt reading: ${malformed}` };
  // The rebuilt reading holds the new values; an answer that set one would write a value the reading was not derived with.
  if (answer.parts.some(setsValues)) return { problem: "the answer does not fit the rebuilt reading: it sets values; an answer to accept only names" };
  const absent = absentSetting(accepted, answer);
  if (absent !== null) return { problem: `the answer does not fit the rebuilt reading: ${absent}` };
  const result = applyConfirm(accepted, answer, () => accepted.interpretation);
  return "problem" in result ? { problem: `the answer does not fit the rebuilt reading: ${result.problem}` } : { accepted: result.edited };
}

/** The accepted description, a refusal needing a user decision, or a problem with the call. Nothing is guessed: fields or
 *  exclusions too many to compare are refused. Expects `derivedProblem` and `discardedProblem` to have found nothing. */
export function applyAccept(
  stored: DataDescription,
  rebuilt: Rebuilt,
  derivedFrom: DerivedFrom,
  context: AcceptContext,
  newInterpretation: () => string,
): AcceptResult {
  try {
    return decideAccept(stored, rebuilt, derivedFrom, context, newInterpretation);
  } catch (error) {
    if (error instanceof TooManyToMatchError)
      return { refused: `its fields or exclusions are too many to compare for content this writer does not know (${error.message})` };
    throw error;
  }
}

function decideAccept(
  stored: DataDescription,
  rebuilt: Rebuilt,
  derivedFrom: DerivedFrom,
  context: AcceptContext,
  newInterpretation: () => string,
): AcceptResult {
  const refusal = refusalOf(stored, rebuilt, derivedFrom, context.dropUnknown);
  if (refusal !== null) return { refused: refusal };
  const keepInputs = inputsKept(stored, derivedFrom, context);
  if (typeof keepInputs !== "boolean") return keepInputs;
  const accepted = assemble(stored, rebuilt, derivedFrom, keepInputs, newInterpretation());
  if (!isDataDescription(accepted)) return { problem: descriptionProblem(accepted) ?? "not a description" };
  if (context.cellsChecked !== true && readsUncheckedCells(accepted)) return { refused: UNCHECKED_CELLS };
  return withKept(stored, rebuilt, accepted, context);
}

/** The accepted reading with the kept confirmations and then the answer recorded, or why a claim does not hold. */
function withKept(stored: DataDescription, rebuilt: Rebuilt, accepted: DataDescription, context: AcceptContext): AcceptResult {
  const keep = context.keepConfirmed;
  if (keep === undefined) return withAnswer(accepted, context.answer);
  const problem = keptProblem(stored.parts, rebuilt.parts, keep);
  if (problem !== null) return { problem: `a kept confirmation does not hold: ${problem}` };
  const kept = applyConfirm(accepted, keep, () => accepted.interpretation);
  return "problem" in kept ? { problem: `a kept confirmation does not hold: ${kept.problem}` } : withAnswer(kept.edited, context.answer);
}
