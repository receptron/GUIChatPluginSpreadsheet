/**
 * A formula as an Excel file stores it, or null when Excel would not read it as this engine does.
 * Excel saves newer functions with a prefix (`_xlfn.XLOOKUP`) and reads a bare newer name as an
 * unknown function, and it writes a spilled range reference as `_xlfn.ANCHORARRAY(A1)`.
 */

import { columnToIndex } from "../engine/parser";
import { EXCEL_FUNCTION_NAMES, PREFIXED_FUNCTION_NAMES, STORED_FUNCTION_NAMES, WORKSHEET_ONLY_FUNCTION_NAMES } from "./excelFunctionNames";

// `stored` is text already in the file's spelling, written as it is.
type TokenKind = "text" | "sheet" | "error" | "word" | "number" | "other" | "stored";

interface Token {
  kind: TokenKind;
  text: string;
}

// Calls whose parameters or function arguments Excel stores under prefixes of their own
// (`_xlpm.x`, `_xleta.SUM`), which this does not write.
const NEEDS_NAME_PREFIXES = new Set(["LET", "LAMBDA", "MAP", "REDUCE", "SCAN", "BYROW", "BYCOL", "MAKEARRAY", "ISOMITTED", "GROUPBY", "PIVOTBY"]);

// The error literals every Excel reads in a formula.
const EXCEL_ERROR_LITERALS = ["#DIV/0!", "#VALUE!", "#NULL!", "#NAME?", "#NUM!", "#REF!", "#N/A"];

const WORD_START = /[A-Za-z_$\\]/;
const WORD_REST = /^[A-Za-z0-9_.$\\]+/;
const NUMBER = /^\d+(?:\.\d*)?(?:[Ee][+-]?\d+)?|^\.\d+(?:[Ee][+-]?\d+)?/;
const CELL_REFERENCE = /^\$?[A-Za-z]{1,3}\$?\d+$/;
const COLUMN_OR_ROW = /^\$?(?:[A-Za-z]{1,3}|\d+)$/;
const LOGICAL = /^(?:TRUE|FALSE)$/i;
// An Excel sheet's last column (XFD) and row; past them a cell-like word is a name to Excel.
const EXCEL_COLUMNS = 16384;
const EXCEL_ROWS = 1048576;
const REFERENCE_PARTS = /^\$?([A-Za-z]*)\$?(\d*)$/;

/** Whether a cell, column or row reference (`$B$2`, `XFD`, `1048576`) lies on an Excel sheet. */
function withinSheet(reference: string): boolean {
  const [, letters = "", digits = ""] = REFERENCE_PARTS.exec(reference) ?? [];
  if (letters === "" && digits === "") return false;
  const columnFits = letters === "" || columnToIndex(letters.toUpperCase()) < EXCEL_COLUMNS;
  const row = Number(digits);
  return columnFits && (digits === "" || (row >= 1 && row <= EXCEL_ROWS));
}

const isCellReference = (word: string): boolean => CELL_REFERENCE.test(word) && withinSheet(word);
const isColumnOrRow = (word: string): boolean => COLUMN_OR_ROW.test(word) && withinSheet(word);
// Operators, brackets, separators and spaces; anything else outside a literal (`.`, `@`, `?`) is a
// syntax Excel reads otherwise or not at all, such as the trim reference `A1:.A10`.
const EXCEL_PUNCTUATION = new Set([..."+-*/^&=<>%(),;:!{} \t\r\n"]);

/** The length of a quoted run starting at `start`, a doubled quote inside it read as one. */
function quotedLength(text: string, start: number): number {
  const quote = text[start] ?? "";
  const closing = new RegExp(`^${quote}(?:[^${quote}]|${quote}${quote})*(?:${quote}|$)`);
  return closing.exec(text.slice(start))?.[0].length ?? text.length - start;
}

/** The token starting at `start`. */
function tokenAt(text: string, start: number): Token {
  const char = text[start] ?? "";
  const rest = text.slice(start);
  if (char === '"') return { kind: "text", text: text.slice(start, start + quotedLength(text, start)) };
  if (char === "'") return { kind: "sheet", text: text.slice(start, start + quotedLength(text, start)) };
  const error = EXCEL_ERROR_LITERALS.find((literal) => rest.toUpperCase().startsWith(literal));
  if (error !== undefined) return { kind: "error", text: rest.slice(0, error.length) };
  if (WORD_START.test(char)) return { kind: "word", text: WORD_REST.exec(rest)?.[0] ?? char };
  const number = NUMBER.exec(rest)?.[0];
  return number === undefined ? { kind: "other", text: char } : { kind: "number", text: number };
}

/** A formula's text as tokens; joined, they are the text again. Iterative, so a long formula cannot overflow the stack. */
export function formulaTokens(text: string): Token[] {
  const tokens: Token[] = [];
  let start = 0;
  while (start < text.length) {
    const token = tokenAt(text, start);
    tokens.push(token);
    start += token.text.length;
  }
  return tokens;
}

const isOther = (token: Token | undefined, char: string): boolean => token?.kind === "other" && token.text === char;

/** The name a call to `name` is stored under, or null when Excel has no such function to call. */
function storedCallName(name: string): string | null {
  const upper = name.toUpperCase();
  const stored = STORED_FUNCTION_NAMES[upper] ?? upper;
  if (!EXCEL_FUNCTION_NAMES.has(upper) || NEEDS_NAME_PREFIXES.has(upper)) return null;
  if (WORKSHEET_ONLY_FUNCTION_NAMES.has(stored)) return `_xlfn._xlws.${stored}`;
  return PREFIXED_FUNCTION_NAMES.has(stored) ? `_xlfn.${stored}` : stored;
}

/** Whether a word that is not a call reads in Excel as it does here: a cell, a column or row of a
 *  range, a sheet's name, or TRUE or FALSE. Any other name (a LET name, a defined name) does not. */
function isPlainWord(tokens: readonly Token[], index: number): boolean {
  const word = tokens[index]?.text ?? "";
  if (LOGICAL.test(word) || isCellReference(word) || isOther(tokens[index + 1], "!")) return true;
  return isColumnOrRow(word) && (isOther(tokens[index - 1], ":") || isOther(tokens[index + 1], ":"));
}

/** Where the reference ending at `index` starts: its sheet prefix (`Data!`, `'My data'!`) included. */
function referenceStart(tokens: readonly Token[], index: number): number {
  if (!isOther(tokens[index - 1], "!")) return index;
  const sheet = tokens[index - 2];
  return sheet?.kind === "word" || sheet?.kind === "sheet" ? index - 2 : index;
}

/** The tokens with each `A1#` written as `_xlfn.ANCHORARRAY(A1)`; null for a `#` after anything but a cell, or
 *  after a reference that `:` joins to another (`Jan:Mar!A1#`, `A1:B2#`), which ANCHORARRAY cannot hold whole. */
function withAnchorArrays(tokens: readonly Token[]): Token[] | null {
  const hashes = tokens.flatMap((token, index) => (isOther(token, "#") ? [index] : []));
  const spilled = hashes.every((index) => tokens[index - 1]?.kind === "word" && isCellReference(tokens[index - 1]?.text ?? ""));
  if (!spilled) return null;
  const opens = new Set(hashes.map((index) => referenceStart(tokens, index - 1)));
  if ([...opens].some((start) => isOther(tokens[start - 1], ":"))) return null;
  return tokens.flatMap((token, index) => {
    const opened: Token[] = opens.has(index) ? [{ kind: "stored", text: "_xlfn.ANCHORARRAY(" }] : [];
    return [...opened, isOther(token, "#") ? { kind: "other", text: ")" } : token];
  });
}

/** One token as Excel stores it, or null when Excel would read it otherwise. */
function storedToken(tokens: readonly Token[], index: number): string | null {
  const token = tokens[index];
  if (token === undefined) return null;
  if (token.kind === "other") return EXCEL_PUNCTUATION.has(token.text) ? token.text : null;
  if (token.kind !== "word") return token.text;
  if (isOther(tokens[index + 1], "(")) return storedCallName(token.text);
  return isPlainWord(tokens, index) ? token.text : null;
}

const CLOSING_BRACKETS: Readonly<Record<string, string>> = { ")": "(", "}": "{" };
// A formula cannot end on these: each needs something after it.
const NEEDS_FOLLOWER = new Set([..."+-*/^&=<>:,;({!"]);

/** Whether a quoted run ends on its own closing quote, not on the half of a doubled one (`"abc""`). */
function isClosedQuote(token: Token): boolean {
  const quote = token.text[0] ?? "";
  return new RegExp(`^${quote}(?:[^${quote}]|${quote}${quote})*${quote}$`).test(token.text);
}

/** Whether every bracket closes the one opened last, and all are closed. */
function bracketsBalance(tokens: readonly Token[]): boolean {
  const open: string[] = [];
  const balanced = tokens.every((token) => {
    if (token.kind !== "other") return true;
    if (token.text === "(" || token.text === "{") return open.push(token.text) > 0;
    const opener = CLOSING_BRACKETS[token.text];
    return opener === undefined || open.pop() === opener;
  });
  return balanced && open.length === 0;
}

// Operators that take an operand on their left; `+` and `-` can also stand alone as signs.
const NEEDS_LEFT_OPERAND = new Set([..."*/^&=<>%"]);
const BINARY_OPERATORS = new Set([..."+-*/^&=<>"]);
// What may not follow a binary operator: the end of an argument, a row or a bracket.
const ENDS_A_PART = new Set([...",;)}"]);
const COMPARISON_PAIRS = new Set(["<=", ">=", "<>"]);
// `#` ends a spilled range reference (`A1#`).
const ENDS_AN_OPERAND = new Set([...")}%#"]);

const otherText = (token: Token | undefined): string | null => (token?.kind === "other" ? token.text : null);

/** Whether the token after `previous` stands where Excel allows it: an operator after an operand, nothing closing after an operator. */
function inPlace(previous: Token | undefined, token: Token): boolean {
  const text = otherText(token);
  const before = otherText(previous);
  if (text === null || before === null) return text === null || !NEEDS_LEFT_OPERAND.has(text) || previous !== undefined;
  if (COMPARISON_PAIRS.has(before + text)) return true;
  if (NEEDS_LEFT_OPERAND.has(text) && !ENDS_AN_OPERAND.has(before)) return false;
  return !(BINARY_OPERATORS.has(before) && ENDS_A_PART.has(text));
}

const REFERENCE_PART = new Set<TokenKind>(["word", "number"]);

/** Whether a token beside `:` can be a range's end: a word, or a number that is a row on the sheet. */
const isRangeEnd = (token: Token | undefined): boolean =>
  token !== undefined && REFERENCE_PART.has(token.kind) && (token.kind !== "number" || isColumnOrRow(token.text));

/** Whether `:` joins two references (or a call answering one) and `!` follows a sheet's name, as Excel reads them. */
/** What a range end is: a cell, a whole column or a whole row. */
function rangeEndKind(text: string): "cell" | "column" | "row" {
  if (CELL_REFERENCE.test(text)) return "cell";
  return /\d/.test(text) ? "row" : "column";
}

/** Whether the two ends of a range are of one kind (`A1:B2`, `A:B`, `1:2`), as Excel requires; `A1:B` is not. Ends
 *  that are sheet names (`Jan:Mar!A1`) or a call's answer (`INDEX(…):A1`, `A1:INDEX(…)`) are not compared. */
function rangeEndsMatch(significant: readonly Token[], index: number): boolean {
  const before = significant[index - 1];
  const after = significant[index + 1];
  if (before === undefined || after === undefined || !isRangeEnd(before) || !isRangeEnd(after)) return true;
  if (isOther(significant[index + 2], "!") || isOther(significant[index + 2], "(")) return true;
  return rangeEndKind(before.text) === rangeEndKind(after.text);
}

function referenceOperatorsInPlace(significant: readonly Token[]): boolean {
  return significant.every((token, index) => {
    const before = significant[index - 1];
    const after = significant[index + 1];
    if (isOther(token, "!")) return (before?.kind === "word" || before?.kind === "sheet") && after !== undefined && REFERENCE_PART.has(after.kind);
    if (!isOther(token, ":")) return true;
    const leftFits = isRangeEnd(before) || isOther(before, ")");
    return leftFits && (isRangeEnd(after) || after?.kind === "sheet") && rangeEndsMatch(significant, index);
  });
}

const STARTS_AN_OPERAND = new Set([..."({"]);
const isWhitespace = (token: Token): boolean => token.text.trim() === "";
const endsOperand = (token: Token): boolean => token.kind !== "other" || ENDS_AN_OPERAND.has(token.text);
const startsOperand = (token: Token): boolean => token.kind !== "other" || STARTS_AN_OPERAND.has(token.text);

/** Whether two operands may stand side by side: a function name before its `(`, or, across a space (Excel's
 *  intersection), a reference before a reference. */
function adjacencyReads(left: Token, right: Token, spaced: boolean): boolean {
  if (!spaced) return left.kind === "word" && isOther(right, "(");
  const referenceEnd = left.kind === "word" || isOther(left, ")") || isOther(left, "#");
  return referenceEnd && (right.kind === "word" || isOther(right, "("));
}

/** Whether every two operands that meet have an operator between them, or meet as Excel reads it (`SUM(`, `A1 B1`). */
function operandsSeparated(tokens: readonly Token[]): boolean {
  return tokens.every((token, index) => {
    if (isWhitespace(token) || !startsOperand(token)) return true;
    const before = tokens.slice(0, index);
    const previousIndex = before.findLastIndex((candidate) => !isWhitespace(candidate));
    const previous = tokens[previousIndex];
    if (previous === undefined || !endsOperand(previous)) return true;
    return adjacencyReads(previous, token, previousIndex < index - 1);
  });
}

/** Whether each separator stands where Excel reads it: `,` inside brackets, `;` between an array constant's rows. */
function separatorsInPlace(tokens: readonly Token[]): boolean {
  const open: string[] = [];
  return tokens.every((token) => {
    const text = otherText(token);
    if (text === "(" || text === "{") open.push(text);
    if (text === ")" || text === "}") open.pop();
    if (text === ",") return open.length > 0;
    return text !== ";" || open[open.length - 1] === "{";
  });
}

/** Whether Excel can parse the shape of `tokens`: not empty, quotes closed, brackets balanced, each operator between its operands. */
function isWellFormed(tokens: readonly Token[]): boolean {
  const significant = tokens.filter((token) => token.text.trim() !== "");
  const last = significant[significant.length - 1];
  if (last === undefined || (last.kind === "other" && NEEDS_FOLLOWER.has(last.text))) return false;
  const quotesClose = tokens.every((token) => (token.kind !== "text" && token.kind !== "sheet") || isClosedQuote(token));
  const operatorsFit = significant.every((token, index) => inPlace(significant[index - 1], token));
  const shaped = operatorsFit && referenceOperatorsInPlace(significant) && operandsSeparated(tokens);
  return quotesClose && shaped && separatorsInPlace(tokens) && bracketsBalance(tokens);
}

/**
 * `formula` (with or without its leading `=`) as an Excel file's `<f>` holds it, without the `=`;
 * null when Excel could not parse it, when it calls a function Excel lacks, uses a name Excel would not read (LET, LAMBDA, a
 * defined name), or uses `@`, which a file writes only through its formula's array flag.
 */
export function excelStoredFormula(formula: string): string | null {
  const read = formulaTokens(formula.replace(/^=/, ""));
  if (!isWellFormed(read)) return null;
  const tokens = withAnchorArrays(read);
  if (tokens === null) return null;
  const stored = tokens.map((_, index) => storedToken(tokens, index));
  return stored.every((text): text is string => text !== null) ? stored.join("") : null;
}
