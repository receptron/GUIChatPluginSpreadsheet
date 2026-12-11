// An Excel workbook's defined names (Name Manager), as SheetJS reads them (`Workbook.Names`), turned into the opened
// sheets' `names`: a sheet's own name on its sheet, a workbook name on the sheet its definition first reads. A name
// this workbook cannot read as Excel does is not kept, with why, and neither is one whose definition reads it; a
// formula reading a name not kept keeps the value Excel saved. Pure: whether a name is a built-in function is injected.

import { formulaTokens, isOther } from "../engine/formulaTokens";
import { nameTableOf, type DefinedNameSpec } from "../engine/definedNames";
import { isRecord } from "../engine/guards";
import { importedFormula, type FormulaBlocker } from "./xlsxFormulaImport";
import { holdsRelativeReference } from "./relativeNameReferences";
import { cutText } from "./cutText";

/** The most defined names an opened workbook keeps; the rest are listed as not kept. */
export const MAX_XLSX_NAMES = 5_000;
// Excel's built-in names (`_xlnm.Print_Area`), and the placeholder it writes for a newer function (`_xlfn.CONCAT`, holding #NAME?).
const BUILT_IN_NAME = /^_xl(?:nm|fn)\./i;
const NO_NAMES: ReadonlySet<string> = new Set();

/** A name as SheetJS reads it: its spelling, definition, the index of the sheet it belongs to (none for the workbook's), comment. */
export interface StoredName {
  Name?: unknown;
  Ref?: unknown;
  Sheet?: unknown;
  Comment?: unknown;
}

export interface NameNotKept {
  name: string;
  reason: string;
}

/** The opened sheets' names, by sheet index, the names not kept, and per sheet the upper-case names its formulas cannot read. */
export interface NamesImport {
  names: DefinedNameSpec[][];
  notKept: NameNotKept[];
  blocked: ReadonlySet<string>[];
}

/** One name of the file: its spec, the opened sheet holding it (null for one whose sheet was not opened), the
 *  upper-case names its definition reads, and why it is not kept (null while it is). */
interface Candidate {
  spec: DefinedNameSpec;
  key: string;
  holder: number | null;
  reads: string[];
  reason: string | null;
}

/** The sheets a name is read against: the workbook's, by index, and the opened ones, in order. */
export interface NameSheets {
  workbook: readonly string[];
  opened: readonly string[];
}

const BLOCKER_REASONS: Readonly<Record<FormulaBlocker, string>> = {
  external: "it reads another workbook",
  table: "it uses an Excel table's structured reference",
  name: "it reads a name not kept",
};
const RELATIVE_REASON = "it holds relative references, which Excel reads from the cell using the name";

const isStoredName = (entry: unknown): entry is StoredName & { Name: string } =>
  isRecord(entry) && typeof entry["Name"] === "string" && entry["Name"] !== "" && !BUILT_IN_NAME.test(entry["Name"]);

const sameName = (one: string, other: string): boolean => one.toUpperCase() === other.toUpperCase();

/** The index among `opened` of the sheet `stored` belongs to: undefined for a workbook name, null for a sheet not opened. */
function ownSheet(stored: StoredName, sheets: NameSheets): number | null | undefined {
  if (typeof stored.Sheet !== "number") return undefined;
  const name = sheets.workbook[stored.Sheet];
  const index = name === undefined ? -1 : sheets.opened.findIndex((opened) => sameName(opened, name));
  return index < 0 ? null : index;
}

/** The index among `opened` of the first sheet `stored` names before a `!`, or 0. */
function firstSheetRead(stored: string, opened: readonly string[]): number {
  const tokens = formulaTokens(stored);
  const sheetAt = tokens.findIndex((token, index) => (token.kind === "word" || token.kind === "sheet") && isOther(tokens[index + 1], "!"));
  const quoted = tokens[sheetAt];
  const name = quoted?.kind === "sheet" ? quoted.text.slice(1, -1).replaceAll("''", "'") : (quoted?.text ?? "");
  return Math.max(
    0,
    opened.findIndex((sheet) => sameName(sheet, name)),
  );
}

/** Why the definition `stored` cannot be read here, or its formula in this engine's spelling. */
function definitionOf(stored: string): { reason: string } | { formula: string } {
  const read = importedFormula(stored, NO_NAMES);
  if (!("formula" in read)) return { reason: BLOCKER_REASONS[read.blocker] };
  if (holdsRelativeReference(stored)) return { reason: RELATIVE_REASON };
  const solid = formulaTokens(stored).filter((token) => token.text.trim() !== "");
  if (solid.length === 1 && solid[0]?.kind === "error") return { reason: `it holds only ${solid[0].text}` };
  return { formula: read.formula };
}

/** `stored` as a candidate: its spec placed on a sheet, with the names `fileNames` (upper-case) its definition reads. */
function candidateOf(stored: StoredName & { Name: string }, sheets: NameSheets, fileNames: ReadonlySet<string>): Candidate {
  const own = ownSheet(stored, sheets);
  const ref = typeof stored.Ref === "string" ? stored.Ref : "";
  const definition = ref.trim() === "" ? { reason: "its definition could not be read" } : definitionOf(ref);
  const comment = typeof stored.Comment === "string" ? { comment: stored.Comment } : {};
  const scope: Pick<DefinedNameSpec, "scope"> = own === undefined ? {} : { scope: "sheet" };
  const refersTo = "formula" in definition ? definition.formula : `=${ref}`;
  const read = importedFormula(ref, fileNames);
  const reads = "names" in read ? read.names.map((name) => name.toUpperCase()) : [];
  const holder = own === undefined ? firstSheetRead(ref, sheets.opened) : own;
  const reason = own === null ? "its sheet was not opened" : "reason" in definition ? definition.reason : null;
  return { spec: { name: stored.Name, refersTo, ...scope, ...comment }, key: stored.Name.toUpperCase(), holder, reads, reason };
}

/** Why the engine refuses `candidate`'s spec on its sheet (its spelling, a LAMBDA named as a function), or null. */
function engineProblem(candidate: Candidate, opened: readonly string[], isBuiltIn: (name: string) => boolean): string | null {
  if (candidate.reason !== null || candidate.holder === null) return candidate.reason;
  const table = nameTableOf([{ name: opened[candidate.holder] ?? "", names: [candidate.spec] }], isBuiltIn);
  return table.problems[0]?.reason ?? null;
}

/** Where a formula looks a name up: the workbook's names, and each opened sheet's own, by upper-case name; the first of two in one scope. */
interface Scopes {
  workbook: Map<string, Candidate>;
  sheets: Map<number, Map<string, Candidate>>;
}

/** The names of the opened sheet `index`'s own scope, made when it has none yet. */
function sheetScope(scopes: Scopes, index: number): Map<string, Candidate> {
  const existing = scopes.sheets.get(index);
  if (existing !== undefined) return existing;
  const created = new Map<string, Candidate>();
  scopes.sheets.set(index, created);
  return created;
}

/** `candidates` by scope; a second name of one spelling in one scope is not kept. */
function scopesOf(candidates: readonly Candidate[]): Scopes {
  const scopes: Scopes = { workbook: new Map(), sheets: new Map() };
  candidates.forEach((candidate) => {
    if (candidate.holder === null) return;
    const holder = candidate.spec.scope === "sheet" ? sheetScope(scopes, candidate.holder) : scopes.workbook;
    if (holder.has(candidate.key)) candidate.reason ??= "it is defined twice";
    else holder.set(candidate.key, candidate);
  });
  return scopes;
}

/** The name `key` as a definition or formula on the sheet `holder` sees it: the sheet's own, else the workbook's. A
 *  workbook name's definition sees only the workbook's names, as the engine reads it. */
const seenFrom = (scopes: Scopes, holder: number | null, key: string): Candidate | undefined =>
  (holder === null ? undefined : scopes.sheets.get(holder)?.get(key)) ?? scopes.workbook.get(key);

const seenBy = (scopes: Scopes, candidate: Candidate, key: string): Candidate | undefined =>
  seenFrom(scopes, candidate.spec.scope === "sheet" ? candidate.holder : null, key);

/** The candidates whose definitions read each upper-case name. */
function readersOf(candidates: readonly Candidate[]): Map<string, Candidate[]> {
  const readers = new Map<string, Candidate[]>();
  candidates.forEach((candidate) =>
    candidate.reads.forEach((key) => {
      const list = readers.get(key);
      if (list === undefined) readers.set(key, [candidate]);
      else list.push(candidate);
    }),
  );
  return readers;
}

/** Each name whose definition reads a name not kept is not kept either, followed through; each name is visited once. */
function withDependentsDropped(candidates: readonly Candidate[], scopes: Scopes): void {
  const readers = readersOf(candidates);
  const pending = candidates.filter((candidate) => candidate.reason !== null);
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const dropped = next;
    (readers.get(dropped.key) ?? [])
      .filter((reader) => reader.reason === null && seenBy(scopes, reader, dropped.key) === dropped)
      .forEach((reader) => {
        reader.reason = `it reads the name ${JSON.stringify(cutText(dropped.spec.name))}, not kept`;
        pending.push(reader);
      });
  }
}

/** The upper-case names a formula on sheet `index` cannot read: the ones it sees not kept, and any sheet's own not kept, which `Sheet!Name` reads. */
function blockedOn(index: number, candidates: readonly Candidate[], scopes: Scopes): ReadonlySet<string> {
  const notKept = candidates.filter((candidate) => candidate.reason !== null);
  const seen = notKept.filter((candidate) => {
    const visible = seenFrom(scopes, index, candidate.key);
    return visible !== undefined && visible.reason !== null;
  });
  const own = notKept.filter((candidate) => candidate.spec.scope === "sheet" && seenFrom(scopes, candidate.holder, candidate.key) === candidate);
  return new Set([...seen, ...own].map((candidate) => candidate.key));
}

/**
 * The names of a workbook, `stored` as SheetJS reads them, as its opened sheets keep them. `sheets` are the workbook's
 * sheets and the opened ones; `isBuiltIn` says whether a name is one of the engine's functions.
 */
export function importedNames(stored: unknown, sheets: NameSheets, isBuiltIn: (name: string) => boolean): NamesImport {
  const entries = (Array.isArray(stored) ? stored : []).filter(isStoredName);
  const fileNames = new Set(entries.map((entry) => entry.Name.toUpperCase()));
  const candidates = entries.map((entry, index) => {
    const candidate = candidateOf(entry, sheets, index < MAX_XLSX_NAMES ? fileNames : NO_NAMES);
    if (index >= MAX_XLSX_NAMES) candidate.reason = `an opened workbook keeps at most ${MAX_XLSX_NAMES} names`;
    candidate.reason = engineProblem(candidate, sheets.opened, isBuiltIn);
    return candidate;
  });
  const scopes = scopesOf(candidates);
  withDependentsDropped(candidates, scopes);
  const kept = candidates.filter((candidate) => candidate.reason === null);
  return {
    names: sheets.opened.map((_, index) => kept.filter((candidate) => candidate.holder === index).map((candidate) => candidate.spec)),
    notKept: candidates.flatMap((candidate) => (candidate.reason === null ? [] : [{ name: candidate.spec.name, reason: candidate.reason }])),
    blocked: sheets.opened.map((_, index) => blockedOn(index, candidates, scopes)),
  };
}
