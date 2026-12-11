// A formula as an Excel file stores it, read back as this engine's spelling: the prefixes Excel writes
// newer names under dropped, and the calls it writes for `A1#` and `@A1` turned back into the operators.
// Pure; works on tokens, so text inside a string literal is never changed.

import { formulaTokens, isOther, type FormulaToken } from "../engine/formulaTokens";
import { isRegisteredFunction } from "./functionList";
import { withStructuredReferences, type FormulaCell } from "../engine/structuredReferences";
import type { Table } from "../engine/tables";
import { indirectNameReads } from "./indirectNameReads";

/** Why a stored formula cannot be kept: it reads another workbook, an Excel table, or a defined name. */
export type FormulaBlocker = "external" | "table" | "name";

/** A formula read back; `resolved` is its A1 form when it keeps structured references. */
export type ImportedFormula = { formula: string; resolved?: string } | { blocker: FormulaBlocker; names: string[] };

/** What a `Sheet!Name` read needs: the file's names, and each opened sheet's own names kept, as `SHEET!NAME`, all
 *  upper-case. The engine reads `Sheet!Name` from that sheet's own names alone, where Excel falls back to the workbook's. */
export interface QualifiedNames {
  fileNames: ReadonlySet<string>;
  ownKept: ReadonlySet<string>;
}

/** The tables an opened workbook keeps, by upper-case name, and the upper-case names of the file's tables it does not;
 *  `qualified` when the workbook's `Sheet!Name` reads are told apart from its plain ones. */
export interface TablesKept {
  tables: ReadonlyMap<string, Table>;
  refused: ReadonlySet<string>;
  qualified?: QualifiedNames;
}

/** The kept tables, and the cell a formula is in. */
export interface TableReading extends TablesKept {
  cell: FormulaCell;
}

// `_xlfn.XLOOKUP`, `_xlfn._xlws.SORT`, a LAMBDA parameter `_xlpm.x`, a function passed by name `_xleta.SUM`.
const STORED_PREFIXES = /^(?:_xlfn\.|_xlws\.|_xlpm\.|_xleta\.)+/i;
export const PARAMETER_PREFIX = /^(?:_xlfn\.)*_xlpm\./i;
const CELL = /^\$?[A-Za-z]{1,3}\$?\d+$/;
const COLUMN = /^\$?[A-Za-z]{1,3}$/;
const ROW = /^\$?\d+$/;
// The operator each call is written for, and whether its operand may be a range (`@A1:A5`) or only a cell (`A1#`).
const OPERATOR_CALLS: Readonly<Record<string, { before: string; after: string; range: boolean }>> = {
  ANCHORARRAY: { before: "", after: "#", range: false },
  SINGLE: { before: "@", after: "", range: true },
};

export const withoutPrefix = (token: FormulaToken): FormulaToken =>
  token.kind === "word" ? { kind: "word", text: token.text.replace(STORED_PREFIXES, "") } : token;

/** Whether the word at `index` names a sheet: before `!` (`Data!A1`), or first of a span of sheets (`Data:Sheet3!A1`). */
const isSheetNameAt = (tokens: readonly FormulaToken[], index: number): boolean =>
  isOther(tokens[index + 1], "!") || (isOther(tokens[index + 1], ":") && tokens[index + 2]?.kind === "word" && isOther(tokens[index + 3], "!"));

/** The tokens with each name's stored prefix dropped; a sheet's name (`_xlfn.Data!A1`) is its own and stays. */
const withoutPrefixes = (tokens: readonly FormulaToken[]): FormulaToken[] =>
  tokens.map((token, index) => (isSheetNameAt(tokens, index) ? token : withoutPrefix(token)));

/** Whether the tokens at `at` are a range of cells, whole columns (`A:C`) or whole rows (`1:3`). */
function isRangeAt(tokens: readonly FormulaToken[], at: number): boolean {
  if (!isOther(tokens[at + 1], ":")) return false;
  const [first, last] = [tokens[at]?.text ?? "", tokens[at + 2]?.text ?? ""];
  return [CELL, COLUMN, ROW].some((part) => part.test(first) && part.test(last));
}

/** How many tokens from `start` make a plain reference: an optional sheet and `!`, then a cell, or with `range` a range. */
export function referenceLength(tokens: readonly FormulaToken[], start: number, range: boolean): number {
  const sheeted = (tokens[start]?.kind === "word" || tokens[start]?.kind === "sheet") && isOther(tokens[start + 1], "!");
  const refAt = sheeted ? start + 2 : start;
  if (range && isRangeAt(tokens, refAt)) return refAt - start + 3;
  return tokens[refAt]?.kind === "word" && CELL.test(tokens[refAt]?.text ?? "") ? refAt - start + 1 : 0;
}

const isSpace = (token: FormulaToken): boolean => token.kind === "other" && token.text.trim() === "";

/** The tokens of an operator call at `index` (`ANCHORARRAY(A1)`) written as its operator (`A1#`), or null when it is not one.
 *  Spaces inside the parentheses are layout (Excel keeps what was typed), so the operand is read without them. */
function operatorAt(tokens: readonly FormulaToken[], index: number): { replaced: FormulaToken[]; length: number } | null {
  const call = OPERATOR_CALLS[(tokens[index]?.kind === "word" ? tokens[index]?.text : "")?.toUpperCase() ?? ""];
  if (call === undefined || !isOther(tokens[index + 1], "(")) return null;
  const close = tokens.findIndex((token, at) => at > index + 1 && isOther(token, ")"));
  if (close < 0) return null;
  const operand = tokens.slice(index + 2, close).filter((token) => !isSpace(token));
  if (operand.length === 0 || referenceLength(operand, 0, call.range) !== operand.length) return null;
  const text = [call.before, ...operand.map((token) => token.text), call.after].join("");
  return { replaced: [{ kind: "other", text }], length: close - index + 1 };
}

/** The tokens with every operator call written as its operator. */
function withOperators(tokens: readonly FormulaToken[]): FormulaToken[] {
  const written: FormulaToken[] = [];
  let index = 0;
  while (index < tokens.length) {
    const operator = operatorAt(tokens, index);
    written.push(...(operator?.replaced ?? [tokens[index] ?? { kind: "other", text: "" }]));
    index += operator?.length ?? 1;
  }
  return written;
}

/** Whether a `[` outside a string literal opens a table's column (`Sales[Amount]`) rather than another workbook (`[1]Sheet1!A1`). */
function bracketBlocker(tokens: readonly FormulaToken[]): FormulaBlocker | null {
  if (tokens.some((token) => token.kind === "sheet" && token.text.includes("["))) return "external";
  const bracket = tokens.findIndex((token) => isOther(token, "["));
  if (bracket < 0) return null;
  return tokens[bracket - 1]?.kind === "word" ? "table" : "external";
}

/** Whether the word at `index` is a call of one of the engine's functions (`RATE(`), which a name of the same spelling does not
 *  hide; a name called like one (a LAMBDA name, `Gone(1)`) is a name read. */
export const callsFunction = (tokens: readonly FormulaToken[], index: number): boolean =>
  isOther(tokens[index + 1], "(") && isRegisteredFunction(withoutPrefix(tokens[index] ?? { kind: "other", text: "" }).text);

/** The defined names a formula reads: words that are names of the workbook, but not a LAMBDA parameter, a sheet before `!`, or a function call,
 *  and the texts it may hand INDIRECT that spell one. */
function namesRead(tokens: readonly FormulaToken[], definedNames: ReadonlySet<string>, qualified?: QualifiedNames): string[] {
  const blocks = (key: string, sheet: string | null): boolean =>
    sheet === null || qualified === undefined ? definedNames.has(key) : qualified.fileNames.has(key) && !qualified.ownKept.has(`${sheet.toUpperCase()}!${key}`);
  const read = tokens.filter(
    (token, index) =>
      token.kind === "word" &&
      !PARAMETER_PREFIX.test(token.text) &&
      !isSheetNameAt(tokens, index) &&
      !callsFunction(tokens, index) &&
      blocks(withoutPrefix(token).text.toUpperCase(), qualifierAt(tokens, index)),
  );
  const indirect = indirectNameReads(tokens, qualified?.fileNames ?? definedNames).filter((through) => blocks(through.name.toUpperCase(), through.sheet));
  return [...new Set([...read.map((token) => withoutPrefix(token).text), ...indirect.map((through) => through.name)])];
}

/** The sheet qualifying the word at `index` (`Data!Rate`, `'Q1 Data'!Rate`), or null when none does. */
export function qualifierAt(tokens: readonly FormulaToken[], index: number): string | null {
  if (!isOther(tokens[index - 1], "!")) return null;
  const sheet = tokens[index - 2];
  return sheet?.kind === "sheet" ? sheet.text.slice(1, -1).replaceAll("''", "'") : (sheet?.text ?? "");
}

/** `tokens` in this engine's spelling, with `=`. */
const engineSpelling = (tokens: readonly FormulaToken[]): string =>
  `=${withOperators(withoutPrefixes(tokens))
    .map((token) => token.text)
    .join("")}`;

/** `stored` with its structured references to `reading`'s tables written as A1 references, or null when it holds
 *  none. Read on the text, not the tokens: an escaped column name (`T[['[Not me']]]`) reads to the tokens as a quoted sheet. */
function tablesResolved(stored: string, reading: TableReading | undefined): FormulaToken[] | null {
  if (reading === undefined || reading.tables.size === 0) return null;
  const resolved = withStructuredReferences(stored, reading.tables, reading.cell);
  return resolved === stored ? null : formulaTokens(resolved);
}

/**
 * `stored`, a formula as a file's `<f>` holds it (without `=`), as this engine reads it (with `=`), or why it
 * cannot be read here. `definedNames` are the workbook's names, upper-cased; a structured reference to one of the
 * tables of `reading` is kept, and `resolved` is then the formula with those written as A1 references.
 */
export function importedFormula(stored: string, definedNames: ReadonlySet<string>, reading?: TableReading): ImportedFormula {
  const tokens = formulaTokens(stored);
  const resolved = tablesResolved(stored, reading);
  const bracket = bracketBlocker(resolved ?? tokens);
  if (bracket !== null) return { blocker: bracket, names: [] };
  // A table not kept, named alone (`ROWS(Raw)`), would answer #NAME? here; the value Excel saved is kept instead.
  if (reading !== undefined && namesRead(resolved ?? tokens, reading.refused).length > 0) return { blocker: "table", names: [] };
  const names = namesRead(resolved ?? tokens, definedNames, reading?.qualified);
  if (names.length > 0) return { blocker: "name", names };
  const formula = engineSpelling(tokens);
  return resolved === null ? { formula } : { formula, resolved: engineSpelling(resolved) };
}
