// An Excel workbook's defined names (Name Manager), as SheetJS reads them (`Workbook.Names`), turned into the opened
// sheets' `names`: a sheet's own name on its sheet, a workbook name on the sheet its definition first reads. A name
// this workbook cannot read as Excel does is not kept, with why, and neither is one whose definition reads it; a
// formula reading a name not kept keeps the value Excel saved. Pure: whether a name is a built-in function is injected.

import { formulaTokens, isOther, type FormulaToken } from "agentcalc/internal/formulaTokens";
import { nameTableOf } from "agentcalc/internal/definedNames";
import type { DefinedNameSpec } from "agentcalc/internal/types";
import { isRecord } from "agentcalc/internal/guards";
import { callsFunction, importedFormula, PARAMETER_PREFIX, qualifierAt, withoutPrefix, type FormulaBlocker, type QualifiedNames } from "./xlsxFormulaImport";
import { holdsRelativeReference } from "./relativeNameReferences";
import { indirectNameReads } from "./indirectNameReads";
import { cutText } from "./cutText";

/** The most defined names an opened workbook keeps; the rest are listed as not kept. */
export const MAX_XLSX_NAMES = 5_000;
/** The longest definition read, Excel's own limit on a formula's length; a longer one is not read, as the file could not come from Excel. */
export const MAX_NAME_DEFINITION_LENGTH = 8_192;
/** The most entries the sheets with names of their own may copy of the names blocked; past it no name is kept. */
export const MAX_BLOCKED_ENTRIES = 1_000_000;
/** The most names of a file read at all; a file holding more keeps none of them, its formulas reading them keeping their saved values. */
export const MAX_XLSX_NAMES_READ = 4 * MAX_XLSX_NAMES;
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
  /** Each opened sheet's upper-case names a plain read of on that sheet cannot be answered here as in Excel. */
  blocked: ReadonlySet<string>[];
  /** What tells a `Sheet!Name` read that can be answered here from one that cannot. */
  qualified: QualifiedNames;
}

/** A name a definition reads: its upper-case key, its spelling, and the sheet that qualifies it (`Data!Rate`), if any. */
interface NameRead {
  key: string;
  text: string;
  sheet: string | null;
}

/** One name of the file: its spec, the opened sheet holding it (null for one whose sheet was not opened), the
 *  names its definition reads, and why it is not kept (null while it is). */
interface Candidate {
  spec: DefinedNameSpec;
  key: string;
  holder: number | null;
  reads: NameRead[];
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
const RELATIVE_REASON = "Excel reads its relative references from the cell using it";
const LONG_REASON = `its definition is longer than Excel's ${MAX_NAME_DEFINITION_LENGTH} characters`;
const LEADING_EQUALS_REASON = 'its definition begins with "=", which is no formula Excel reads';

const isStoredName = (entry: unknown): entry is StoredName & { Name: string } =>
  isRecord(entry) && typeof entry["Name"] === "string" && entry["Name"] !== "" && !BUILT_IN_NAME.test(entry["Name"]);

// Each list of opened sheets' upper-case names to their first index, made once per list: names are matched
// against it per defined name, and a scan per name would make the work grow with names times sheets.
const SHEET_INDEXES = new WeakMap<readonly string[], ReadonlyMap<string, number>>();

function indexed(opened: readonly string[]): ReadonlyMap<string, number> {
  const byName = new Map<string, number>();
  opened.forEach((sheet, index) => {
    if (!byName.has(sheet.toUpperCase())) byName.set(sheet.toUpperCase(), index);
  });
  SHEET_INDEXES.set(opened, byName);
  return byName;
}

/** The index among `opened` of the sheet `name` names in any case, or -1. */
const indexAmong = (opened: readonly string[], name: string): number => (SHEET_INDEXES.get(opened) ?? indexed(opened)).get(name.toUpperCase()) ?? -1;

/** Whether `stored` names its sheet with something other than a sheet index, so its scope cannot be told. */
const hasUnreadableSheet = (stored: StoredName): boolean =>
  stored.Sheet !== undefined && stored.Sheet !== null && !(typeof stored.Sheet === "number" && Number.isInteger(stored.Sheet) && stored.Sheet >= 0);

/** The index among `opened` of the sheet `stored` belongs to: undefined for a workbook name, null for a sheet not opened
 *  or one not named by an index. */
function ownSheet(stored: StoredName, sheets: NameSheets): number | null | undefined {
  if (hasUnreadableSheet(stored)) return null;
  if (typeof stored.Sheet !== "number") return undefined;
  const name = sheets.workbook[stored.Sheet];
  const index = name === undefined ? -1 : indexAmong(sheets.opened, name);
  return index < 0 ? null : index;
}

const isSheetToken = (token: FormulaToken | undefined): boolean => token?.kind === "word" || token?.kind === "sheet";

/** A sheet token's name as written, quotes taken off. */
const sheetText = (token: FormulaToken): string => (token.kind === "sheet" ? token.text.slice(1, -1).replaceAll("''", "'") : token.text);

/** The sheets the token at `index` names when a `!` follows it: both ends of a 3-D span (`First:Last!A1`, quoted or
 *  not), since a sheet name cannot hold a `:`. */
function sheetsBefore(tokens: readonly FormulaToken[], index: number): string[] {
  const token = tokens[index];
  if (token === undefined || !isSheetToken(token) || !isOther(tokens[index + 1], "!")) return [];
  const first = tokens[index - 2];
  const spanned = isOther(tokens[index - 1], ":") && first !== undefined && isSheetToken(first) && !isOther(tokens[index - 3], "!");
  return [...(spanned ? [sheetText(first)] : []), ...sheetText(token).split(":")];
}

/** The sheets `stored` names before a `!`, as written. */
function sheetsNamed(stored: string): string[] {
  const tokens = formulaTokens(stored);
  return tokens.flatMap((_, index) => sheetsBefore(tokens, index));
}

/** Whether `stored` reads a sheet that was not opened (a chart sheet, or one the file does not hold), which the engine cannot answer as Excel did. */
const readsUnopenedSheet = (stored: string, opened: readonly string[]): boolean => sheetsNamed(stored).some((name) => indexAmong(opened, name) < 0);

/** The index among `opened` of the first sheet `stored` names before a `!`, or 0. */
function firstSheetRead(stored: string, opened: readonly string[]): number {
  const tokens = formulaTokens(stored);
  const sheetAt = tokens.findIndex((token, index) => isSheetToken(token) && isOther(tokens[index + 1], "!"));
  const quoted = tokens[sheetAt];
  const name = quoted === undefined ? "" : sheetText(quoted);
  return Math.max(0, indexAmong(opened, name));
}

/** Why the definition `stored` cannot be read here, or its formula in this engine's spelling. */
function definitionOf(stored: string): { reason: string } | { formula: string } {
  if (stored.trimStart().startsWith("=")) return { reason: LEADING_EQUALS_REASON };
  const read = importedFormula(stored, NO_NAMES);
  if (!("formula" in read)) return { reason: BLOCKER_REASONS[read.blocker] };
  if (holdsRelativeReference(stored)) return { reason: RELATIVE_REASON };
  const solid = formulaTokens(stored).filter((token) => token.text.trim() !== "");
  if (solid.length === 1 && solid[0]?.kind === "error") return { reason: `it holds only ${solid[0].text}` };
  return { formula: read.formula };
}

/** The names of `fileNames` (upper-case) the definition `stored` reads, each with the sheet qualifying it. */
function namesReadBy(stored: string, fileNames: ReadonlySet<string>): NameRead[] {
  const read = importedFormula(stored, fileNames);
  const keys = new Set("names" in read ? read.names.map((name) => name.toUpperCase()) : []);
  if (keys.size === 0) return [];
  const allTokens = formulaTokens(stored);
  const tokens = allTokens.filter((token) => token.text.trim() !== "");
  const indirect = indirectNameReads(allTokens, keys).map(({ name, sheet }) => ({ key: name.toUpperCase(), text: name, sheet }));
  return indirect.concat(namesWritten(tokens, keys));
}

/** The names of `keys` the solid `tokens` of a definition write as words, each with the sheet qualifying it. */
function namesWritten(tokens: readonly FormulaToken[], keys: ReadonlySet<string>): NameRead[] {
  return tokens.flatMap((token, index) => {
    const text = withoutPrefix(token).text;
    const key = text.toUpperCase();
    if (token.kind !== "word" || PARAMETER_PREFIX.test(token.text) || !keys.has(key)) return [];
    if (isOther(tokens[index + 1], "!") || callsFunction(tokens, index)) return [];
    return [{ key, text, sheet: qualifierAt(tokens, index) }];
  });
}

/** `stored`'s definition as written (empty when too long to read), and its formula here or why it cannot be read. */
function writtenDefinition(stored: StoredName): { ref: string; definition: { reason: string } | { formula: string } } {
  const written = typeof stored.Ref === "string" ? stored.Ref : "";
  if (written.length > MAX_NAME_DEFINITION_LENGTH) return { ref: "", definition: { reason: LONG_REASON } };
  return { ref: written, definition: written.trim() === "" ? { reason: "its definition could not be read" } : definitionOf(written) };
}

/** Why `stored`, on the opened sheet `own` with the definition read, is not kept; null when nothing stops it yet. */
function candidateReason(
  stored: StoredName,
  own: number | null | undefined,
  read: ReturnType<typeof writtenDefinition>,
  opened: readonly string[],
): string | null {
  if (hasUnreadableSheet(stored)) return "its sheet could not be read";
  if (own === null) return "its sheet was not opened";
  if ("reason" in read.definition) return read.definition.reason;
  return readsUnopenedSheet(read.ref, opened) ? "it reads a sheet that was not opened" : null;
}

/** `stored` as a candidate: its spec placed on a sheet, with the names `fileNames` (upper-case) its definition reads. */
function candidateOf(stored: StoredName & { Name: string }, sheets: NameSheets, fileNames: ReadonlySet<string>): Candidate {
  const own = ownSheet(stored, sheets);
  const read = writtenDefinition(stored);
  const comment = typeof stored.Comment === "string" ? { comment: stored.Comment } : {};
  const scope: Pick<DefinedNameSpec, "scope"> = own === undefined ? {} : { scope: "sheet" };
  const refersTo = "formula" in read.definition ? read.definition.formula : `=${read.ref}`;
  const holder = own === undefined ? firstSheetRead(read.ref, sheets.opened) : own;
  const reason = candidateReason(stored, own, read, sheets.opened);
  return {
    spec: { name: stored.Name, refersTo, ...scope, ...comment },
    key: stored.Name.toUpperCase(),
    holder,
    reads: namesReadBy(read.ref, fileNames),
    reason,
  };
}

/** Why the engine refuses `candidate`'s spec on its sheet (its spelling, a LAMBDA named as a function), or null. */
function engineProblem(candidate: Candidate, opened: readonly string[], isBuiltIn: (name: string) => boolean): string | null {
  if (candidate.reason !== null || candidate.holder === null) return candidate.reason;
  const table = nameTableOf([{ name: opened[candidate.holder] ?? "", names: [candidate.spec] }], isBuiltIn);
  return table.problems[0]?.reason ?? null;
}

/** Where a formula looks a name up: the workbook's names, and each opened sheet's own, by upper-case name; the first of
 *  two in one scope. `opened` are the opened sheets' names. */
interface Scopes {
  workbook: Map<string, Candidate>;
  sheets: Map<number, Map<string, Candidate>>;
  opened: readonly string[];
}

/** The names of the opened sheet `index`'s own scope, made when it has none yet. */
function sheetScope(scopes: Scopes, index: number): Map<string, Candidate> {
  const existing = scopes.sheets.get(index);
  if (existing !== undefined) return existing;
  const created = new Map<string, Candidate>();
  scopes.sheets.set(index, created);
  return created;
}

/** `candidates` by scope. A name not kept holds its spelling's place only until one that is kept comes, as the engine,
 *  given only the names kept, reads it; a second kept name of one spelling in one scope is not kept. */
function scopesOf(candidates: readonly Candidate[], opened: readonly string[]): Scopes {
  const scopes: Scopes = { workbook: new Map(), sheets: new Map(), opened };
  candidates.forEach((candidate) => {
    if (candidate.holder === null) return;
    const holder = candidate.spec.scope === "sheet" ? sheetScope(scopes, candidate.holder) : scopes.workbook;
    const existing = holder.get(candidate.key);
    if (existing === undefined || (existing.reason !== null && candidate.reason === null)) holder.set(candidate.key, candidate);
    else if (candidate.reason === null) candidate.reason = "it is defined twice";
  });
  return scopes;
}

/** The name `key` as a definition or formula on the sheet `holder` sees it: the sheet's own, else the workbook's. A
 *  workbook name's definition sees only the workbook's names, as the engine reads it. */
const seenFrom = (scopes: Scopes, holder: number | null, key: string): Candidate | undefined =>
  (holder === null ? undefined : scopes.sheets.get(holder)?.get(key)) ?? scopes.workbook.get(key);

/** The name `read` stands for in `reader`'s definition: one `Sheet!Name` qualifies is that sheet's own, as the engine
 *  reads it; any other is the one the definition sees. */
function resolved(scopes: Scopes, reader: Candidate, read: NameRead): Candidate | undefined {
  if (read.sheet === null) return seenFrom(scopes, reader.spec.scope === "sheet" ? reader.holder : null, read.key);
  const sheet = read.sheet;
  const index = indexAmong(scopes.opened, sheet);
  return index < 0 ? undefined : scopes.sheets.get(index)?.get(read.key);
}

/** The candidates whose definitions read each candidate, each resolved once: `readers.get(name)` read `name` itself. */
function readersOf(candidates: readonly Candidate[], scopes: Scopes): Map<Candidate, Candidate[]> {
  const readers = new Map<Candidate, Candidate[]>();
  candidates.forEach((reader) =>
    reader.reads.forEach((read) => {
      const target = resolved(scopes, reader, read);
      if (target === undefined) return;
      const list = readers.get(target);
      if (list === undefined) readers.set(target, [reader]);
      else if (list.at(-1) !== reader) list.push(reader);
    }),
  );
  return readers;
}

/** The kept candidates reading `Sheet!Name` where that sheet holds no such name here, each marked not kept. */
function unresolvedReaders(candidates: readonly Candidate[], scopes: Scopes): Candidate[] {
  return candidates.filter((reader) => {
    const missing = reader.reads.find((read) => read.sheet !== null && resolved(scopes, reader, read) === undefined);
    if (reader.reason !== null || missing === undefined) return false;
    reader.reason = `it reads ${cutText(`${missing.sheet ?? ""}!${missing.text}`)}, not kept`;
    return true;
  });
}

/** Each name whose definition reads a name not kept is not kept either, followed through; each name is visited once. */
function withDependentsDropped(candidates: readonly Candidate[], scopes: Scopes): void {
  const readers = readersOf(candidates, scopes);
  const pending = [...candidates.filter((candidate) => candidate.reason !== null), ...unresolvedReaders(candidates, scopes)];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const dropped = next;
    (readers.get(dropped) ?? [])
      .filter((reader) => reader.reason === null)
      .forEach((reader) => {
        reader.reason = `it reads the name ${JSON.stringify(cutText(dropped.spec.name))}, not kept`;
        pending.push(reader);
      });
  }
}

/** `shared` as a sheet with names of its own (`local`) sees it: each of its own names blocked just when not kept. */
function withLocal(shared: ReadonlySet<string>, local: ReadonlyMap<string, Candidate>): Set<string> {
  const blocked = new Set(shared);
  local.forEach((candidate, key) => {
    if (candidate.reason === null) blocked.delete(key);
    else blocked.add(key);
  });
  return blocked;
}

/** The upper-case names a plain read on each opened sheet cannot be answered for as in Excel: the ones it sees not
 *  kept. One set serves every sheet without names of its own; null when the sheets with names of their own would copy
 *  it past `MAX_BLOCKED_ENTRIES`. */
function blockedSets(scopes: Scopes): ReadonlySet<string>[] | null {
  const shared = new Set([...scopes.workbook].flatMap(([key, candidate]) => (candidate.reason === null ? [] : [key])));
  const localSheets = scopes.opened.filter((_, index) => (scopes.sheets.get(index)?.size ?? 0) > 0).length;
  if (localSheets * shared.size > MAX_BLOCKED_ENTRIES) return null;
  return scopes.opened.map((_, index) => {
    const local = scopes.sheets.get(index);
    return local === undefined || local.size === 0 ? shared : withLocal(shared, local);
  });
}

/** Each opened sheet's own names kept, as `SHEET!NAME` upper-case: the `Sheet!Name` reads the engine answers as Excel does. */
function ownKept(scopes: Scopes): Set<string> {
  return new Set(
    [...scopes.sheets].flatMap(([index, local]) =>
      [...local].flatMap(([key, candidate]) => (candidate.reason === null ? [`${(scopes.opened[index] ?? "").toUpperCase()}!${key}`] : [])),
    ),
  );
}

const CAP_REASON = `an opened workbook keeps at most ${MAX_XLSX_NAMES} names`;

/** The names of a file whose names cannot all be followed, for `reason`: none kept, every one blocked on every sheet, so the formulas reading them keep their saved values. */
function overflowing(entries: readonly (StoredName & { Name: string })[], sheets: NameSheets, reason: string): NamesImport {
  const blocked = new Set(entries.map((entry) => entry.Name.toUpperCase()));
  return {
    names: sheets.opened.map(() => []),
    notKept: entries.map((entry) => ({ name: entry.Name, reason })),
    blocked: sheets.opened.map(() => blocked),
    qualified: { fileNames: blocked, ownKept: new Set() },
  };
}

/** Every name that would be kept past the first `MAX_XLSX_NAMES` of them, marked not kept: a name not kept for any
 *  other reason does not count. How many were marked. */
function withinCap(candidates: readonly Candidate[]): number {
  const past = candidates.filter((candidate) => candidate.reason === null).slice(MAX_XLSX_NAMES);
  past.forEach((candidate) => {
    candidate.reason = CAP_REASON;
  });
  return past.length;
}

/** The scopes once every name not kept is known: names dropped with what they read before the cap is counted, so a
 *  name dropped that way takes no place under it, and again after it for the readers of the names it cut. */
function settledScopes(candidates: readonly Candidate[], opened: readonly string[]): Scopes {
  const scopes = scopesOf(candidates, opened);
  withDependentsDropped(candidates, scopes);
  if (withinCap(candidates) === 0) return scopes;
  const capped = scopesOf(candidates, opened);
  withDependentsDropped(candidates, capped);
  return capped;
}

/** Each of `entries` as a candidate, marked not kept for its own definition or by the engine. */
function judgedCandidates(
  entries: readonly (StoredName & { Name: string })[],
  sheets: NameSheets,
  fileNames: ReadonlySet<string>,
  isBuiltIn: (name: string) => boolean,
): Candidate[] {
  const candidates = entries.map((entry) => {
    const candidate = candidateOf(entry, sheets, fileNames);
    candidate.reason = engineProblem(candidate, sheets.opened, isBuiltIn);
    return candidate;
  });
  return candidates;
}

/**
 * The names of a workbook, `stored` as SheetJS reads them, as its opened sheets keep them. `sheets` are the workbook's
 * sheets and the opened ones; `isBuiltIn` says whether a name is one of the engine's functions.
 */
export function importedNames(stored: unknown, sheets: NameSheets, isBuiltIn: (name: string) => boolean): NamesImport {
  const entries = (Array.isArray(stored) ? stored : []).filter(isStoredName);
  if (entries.length > MAX_XLSX_NAMES_READ) return overflowing(entries, sheets, `the file holds more than ${MAX_XLSX_NAMES_READ} names`);
  const fileNames = new Set(entries.map((entry) => entry.Name.toUpperCase()));
  const candidates = judgedCandidates(entries, sheets, fileNames, isBuiltIn);
  const scopes = settledScopes(candidates, sheets.opened);
  const blocked = blockedSets(scopes);
  if (blocked === null) return overflowing(entries, sheets, "its sheets hold too many names of their own to follow");
  const kept = candidates.filter((candidate) => candidate.reason === null);
  return {
    names: sheets.opened.map((_, index) => kept.filter((candidate) => candidate.holder === index).map((candidate) => candidate.spec)),
    notKept: candidates.flatMap((candidate) => (candidate.reason === null ? [] : [{ name: candidate.spec.name, reason: candidate.reason }])),
    blocked,
    qualified: { fileNames, ownKept: ownKept(scopes) },
  };
}
