// What `accept` writes (Revision 25, §5 lines 71–74 and 85): a reading rebuilt from the bytes replaces the stored one,
// while everything the rebuilt reading does not own is kept, and nothing unknown is lost without a decision. Pure.

import { isRecord } from "./checks.js";
import { descriptionProblem, isDataDescription, sameUuid } from "./guards.js";
import { sameSnapshot } from "./observe.js";
import { readsUncheckedCells, TABLE1_ID, TABLE1_KEYS } from "./table1.js";
import type { DataDescription, DataPart, Member, Snapshot } from "./types.js";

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

/** The snapshots of the files the reading was derived from, as `readFiles` returned them. */
export interface DerivedFrom {
  describes: Snapshot;
  members: { name: string; describes: Snapshot }[];
}

export interface AcceptContext {
  /** Whether `readVerified` found the stored dataset `fresh`. */
  fresh: boolean;
  detachInputs: boolean;
}

export type AcceptResult = { accepted: DataDescription } | { refused: string } | { problem: string };

const KNOWN_EXTENSIONS = new Set([TABLE1_ID]);
const PART_KEYS = new Set(["id", "kind", "requires", "extensions", "annotations"]);
const MEMBER_KEYS = new Set(["name", "role", "describes"]);

const unknownEntries = (value: unknown, known: ReadonlySet<string>): [string, unknown][] =>
  isRecord(value) ? Object.entries(value).filter(([key]) => !known.has(key)) : [];

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Whether `candidate` holds every one of `entries` with an equal value. */
const holdsAll = (candidate: unknown, entries: [string, unknown][]): boolean =>
  isRecord(candidate) && entries.every(([key, value]) => key in candidate && sameJson(candidate[key], value));

/** Whether each stored item's unknown properties appear together on some rebuilt item. */
const keepsItems = (stored: unknown, rebuilt: unknown, known: ReadonlySet<string>): boolean =>
  (Array.isArray(stored) ? stored : []).every((item) => {
    const entries = unknownEntries(item, known);
    return entries.length === 0 || (Array.isArray(rebuilt) && rebuilt.some((candidate) => holdsAll(candidate, entries)));
  });

/** Whether everything the stored `table@1` holds that `table@1` does not define is still in the rebuilt one. */
export function keepsUnknownTable(stored: unknown, rebuilt: unknown): boolean {
  if (!isRecord(stored)) return true;
  const target = isRecord(rebuilt) ? rebuilt : {};
  return (
    holdsAll(target, unknownEntries(stored, TABLE1_KEYS.table)) &&
    (unknownEntries(stored["csv"], TABLE1_KEYS.csv).length === 0 || holdsAll(target["csv"], unknownEntries(stored["csv"], TABLE1_KEYS.csv))) &&
    keepsItems(stored["fields"], target["fields"], TABLE1_KEYS.field) &&
    keepsItems(stored["exclude"], target["exclude"], TABLE1_KEYS.exclusion)
  );
}

const tableOf = (extensions: unknown): unknown => (isRecord(extensions) ? extensions[TABLE1_ID] : undefined);

/** Whether a stored part holds anything `accept` would lose by removing it. */
function carriesUnknown(part: DataPart): boolean {
  const others = Object.keys(part.extensions).filter((id) => id !== TABLE1_ID);
  const annotated = part.annotations !== undefined && Object.keys(part.annotations).length > 0;
  return others.length > 0 || annotated || unknownEntries(part, PART_KEYS).length > 0 || !keepsUnknownTable(tableOf(part.extensions), undefined);
}

const withoutKey = (value: Record<string, unknown>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(value).filter(([name]) => name !== key));

const withoutTable = (extensions: unknown): Record<string, unknown> => (isRecord(extensions) ? withoutKey(extensions, TABLE1_ID) : {});

/** `confirmed` removed from a table and its fields: no confirmation survives a rebuilt reading in this step. */
function unconfirmed(table: unknown): unknown {
  if (!isRecord(table)) return table;
  const rest = withoutKey(table, "confirmed");
  return Array.isArray(rest["fields"]) ? { ...rest, fields: rest["fields"].map((field) => (isRecord(field) ? withoutKey(field, "confirmed") : field)) } : rest;
}

/** Extensions with the rebuilt `table@1` (unconfirmed) and the stored others, unless the rebuilt ones replace them. */
function mergedExtensions(stored: unknown, rebuilt: Record<string, unknown> | undefined): Record<string, unknown> {
  const merged = { ...withoutTable(stored), ...rebuilt };
  return TABLE1_ID in merged ? { ...merged, [TABLE1_ID]: unconfirmed(merged[TABLE1_ID]) } : merged;
}

function mergedPart(stored: DataPart | undefined, rebuilt: DataPart): DataPart {
  const annotations = { ...stored?.annotations, ...rebuilt.annotations };
  const part = { ...stored, ...rebuilt, extensions: mergedExtensions(stored?.extensions, rebuilt.extensions) };
  return Object.keys(annotations).length > 0 ? { ...part, annotations } : part;
}

const storedPart = (stored: DataDescription, id: string): DataPart | undefined => (stored.parts ?? []).find((part) => sameUuid(part.id, id));

/** Why the parts cannot be accepted without a user decision, or null. */
function partsRefusal(stored: DataDescription, rebuilt: DataPart[]): string | null {
  const removed = (stored.parts ?? []).filter((part) => !rebuilt.some((item) => sameUuid(item.id, part.id)));
  const carrying = removed.find(carriesUnknown);
  if (carrying !== undefined) return `part ${carrying.id} would be removed with content this writer does not know`;
  const losing = rebuilt.find((part) => !keepsUnknownTable(tableOf(storedPart(stored, part.id)?.extensions), tableOf(part.extensions)));
  return losing === undefined ? null : `part ${losing.id} would lose ${TABLE1_ID} content this writer does not know`;
}

function membersRefusal(stored: DataDescription, rebuilt: RebuiltMember[]): string | null {
  const removed = (stored.members ?? []).filter((member) => !rebuilt.some((item) => item.name === member.name));
  const carrying = removed.find((member) => unknownEntries(member, MEMBER_KEYS).length > 0);
  return carrying === undefined ? null : `member ${carrying.name} would be removed with content this writer does not know`;
}

function mergedMembers(stored: DataDescription, rebuilt: RebuiltMember[], derivedFrom: DerivedFrom): Member[] {
  return rebuilt.map((member) => {
    const describes = derivedFrom.members.find((item) => item.name === member.name)?.describes;
    if (describes === undefined) throw new Error(`no snapshot for member ${member.name}`);
    return { ...(stored.members ?? []).find((item) => item.name === member.name), ...member, describes };
  });
}

const namesOf = (items: { name: string }[]): string[] => items.map((item) => item.name).sort();

/** Why `derivedFrom` does not describe exactly the files `rebuilt` lists, or null. */
export function derivedProblem(rebuilt: Rebuilt, derivedFrom: DerivedFrom): string | null {
  const listed = namesOf(rebuilt.members ?? []);
  if (new Set(listed).size !== listed.length) return "the rebuilt reading lists a member twice";
  return sameJson(listed, namesOf(derivedFrom.members)) ? null : "derivedFrom must give a snapshot for exactly the members the rebuilt reading lists";
}

const requiredIds = (stored: DataDescription, rebuilt: Rebuilt): string[] =>
  [stored, rebuilt, ...(stored.parts ?? []), ...(rebuilt.parts ?? [])].flatMap((location) => location.requires ?? []);

function requiresRefusal(stored: DataDescription, rebuilt: Rebuilt): string | null {
  const unknown = requiredIds(stored, rebuilt).find((id) => !KNOWN_EXTENSIONS.has(id));
  return unknown === undefined ? null : `it requires ${unknown}, which this writer does not know`;
}

/** Whether `derivedFrom` names the stored files, with the stored snapshots. */
export function sameFiles(stored: DataDescription, derivedFrom: DerivedFrom): boolean {
  const members = stored.members ?? [];
  const matches = (item: { name: string; describes: Snapshot }): boolean =>
    members.some((member) => member.name === item.name && sameSnapshot(member.describes, item.describes));
  return sameSnapshot(stored.describes, derivedFrom.describes) && members.length === derivedFrom.members.length && derivedFrom.members.every(matches);
}

/** Whether the inputs stay: only on a fresh dataset whose files are unchanged (§5 line 74); otherwise a user decision. */
function inputsKept(stored: DataDescription, derivedFrom: DerivedFrom, context: AcceptContext): boolean | { refused: string } {
  if ((stored.inputs ?? []).length === 0 || (context.fresh && sameFiles(stored, derivedFrom))) return true;
  return context.detachInputs ? false : { refused: "it is made from inputs and its files or membership changed: detaching them needs detachInputs" };
}

const OWNED_KEYS = new Set(["format", "describes", "interpretation", "members", "parts", "extensions", "requires", "inputs"]);

function assemble(stored: DataDescription, rebuilt: Rebuilt, derivedFrom: DerivedFrom, keepInputs: boolean, interpretation: string): unknown {
  const extensions = mergedExtensions(stored.extensions, rebuilt.extensions);
  const members = mergedMembers(stored, rebuilt.members ?? [], derivedFrom);
  return {
    ...Object.fromEntries(Object.entries(stored).filter(([key]) => !OWNED_KEYS.has(key))),
    format: rebuilt.format,
    describes: derivedFrom.describes,
    interpretation,
    ...(members.length > 0 ? { members } : {}),
    ...(rebuilt.parts === undefined ? {} : { parts: rebuilt.parts.map((part) => mergedPart(storedPart(stored, part.id), part)) }),
    ...(Object.keys(extensions).length > 0 ? { extensions } : {}),
    ...(rebuilt.requires === undefined ? {} : { requires: rebuilt.requires }),
    ...(keepInputs && stored.inputs !== undefined ? { inputs: stored.inputs } : {}),
  };
}

function refusalOf(stored: DataDescription, rebuilt: Rebuilt): string | null {
  const datasetTable = keepsUnknownTable(tableOf(stored.extensions), tableOf(rebuilt.extensions))
    ? null
    : `the dataset-wide reading would lose ${TABLE1_ID} content this writer does not know`;
  return requiresRefusal(stored, rebuilt) ?? partsRefusal(stored, rebuilt.parts ?? []) ?? membersRefusal(stored, rebuilt.members ?? []) ?? datasetTable;
}

/** The accepted description, a refusal needing a user decision, or a problem with the call. Nothing is guessed. */
export function applyAccept(
  stored: DataDescription,
  rebuilt: Rebuilt,
  derivedFrom: DerivedFrom,
  context: AcceptContext,
  newInterpretation: () => string,
): AcceptResult {
  const problem = derivedProblem(rebuilt, derivedFrom);
  if (problem !== null) return { problem };
  const refusal = refusalOf(stored, rebuilt);
  if (refusal !== null) return { refused: refusal };
  const keepInputs = inputsKept(stored, derivedFrom, context);
  if (typeof keepInputs !== "boolean") return keepInputs;
  const accepted = assemble(stored, rebuilt, derivedFrom, keepInputs, newInterpretation());
  if (!isDataDescription(accepted)) return { problem: descriptionProblem(accepted) ?? "not a description" };
  // Until the workbook reader lands, a sheet cannot be shown to exist in the bytes, and §7 has accept refuse one that does not.
  return readsUncheckedCells(accepted)
    ? { refused: `its ${TABLE1_ID} reading names cells that cannot be checked yet (a sheet, or a file other than CSV or TSV)` }
    : { accepted };
}
