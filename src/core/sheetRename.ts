// A formula's references to a renamed sheet, rewritten to its new name as Excel does when a sheet
// is renamed: `Old!A1`, `'Old'!A1`, `old!A1`, and either end of `Old:Mar!A1` or `'Old:Mar'!A1`.
// Text in quotes is left alone (Excel does not rewrite the text INDIRECT reads either). Pure.

import { formulaTokens, isOther, isWhitespace, type FormulaToken } from "../engine/formulaTokens";
import { sheetNameMatching, unquotedSheetName } from "../engine/sheetNames";

// A cell-like word is a cell, never a sheet: Excel writes a sheet named so in quotes.
const CELL_LIKE = /^\$?[A-Za-z]{1,3}\$?\d+$/;
// A name written without quotes: letters, digits, `_` and `.`, not starting with a digit or `.`.
const BARE_NAME = /^[\p{L}_][\p{L}\p{N}_.]*$/u;
// Names Excel quotes although their characters would do: R1C1 references and the logicals.
const QUOTED_ANYWAY = /^(?:R\d*C?\d*|C\d*|TRUE|FALSE)$/i;

/** The sheet names a written prefix part holds: a quoted span (`'Jan:Mar'`) holds two. */
const namesIn = (token: FormulaToken): string[] => (token.kind === "sheet" ? unquotedSheetName(token.text).split(":") : [token.text]);

const isNameToken = (token: FormulaToken | undefined): token is FormulaToken =>
  token !== undefined && (token.kind === "sheet" || (token.kind === "word" && !CELL_LIKE.test(token.text)));

/** A sheet prefix written at a token: its sheet names, whether it was quoted, the text between the two names
 *  of a span as written (`:` or ` : `), and how many tokens it takes. */
interface Prefix {
  names: string[];
  quoted: boolean;
  separator: string;
  length: number;
}

const isSpaceAt = (tokens: FormulaToken[], at: number): boolean => {
  const token = tokens[at];
  return token !== undefined && isWhitespace(token);
};

/** The index of the first token from `index` on that is not whitespace. A loop, not recursion: each space is a token of its own. */
function skipSpaces(tokens: FormulaToken[], index: number): number {
  let at = index;
  while (isSpaceAt(tokens, at)) at += 1;
  return at;
}

/** The sheet prefix starting at token `index` (`Data`, `'Q1 Data'`, `Jan:Mar`, `Jan : Mar`, before its `!`), or null. */
function prefixAt(tokens: FormulaToken[], index: number): Prefix | null {
  const first = tokens[index];
  if (!isNameToken(first)) return null;
  if (isOther(tokens[index + 1], "!")) return { names: namesIn(first), quoted: first.kind === "sheet", separator: ":", length: 1 };
  const colon = skipSpaces(tokens, index + 1);
  const lastIndex = skipSpaces(tokens, colon + 1);
  const last = tokens[lastIndex];
  if (!isOther(tokens[colon], ":") || !isNameToken(last) || !isOther(tokens[lastIndex + 1], "!")) return null;
  const separator = tokens
    .slice(index + 1, lastIndex)
    .map((token) => token.text)
    .join("");
  return { names: [...namesIn(first), ...namesIn(last)], quoted: first.kind === "sheet" || last.kind === "sheet", separator, length: lastIndex - index + 1 };
}

/** Whether a sheet name must be written in quotes. */
export const needsQuotes = (name: string): boolean => !BARE_NAME.test(name) || CELL_LIKE.test(name) || QUOTED_ANYWAY.test(name);

const quotedName = (text: string): string => `'${text.replaceAll("'", "''")}'`;

/** A sheet prefix with the renamed sheet's new name, or null when it does not name that sheet. */
function renamedPrefix(prefix: Prefix, sheetNames: readonly string[], oldName: string, newName: string): string | null {
  const names = prefix.names.map((written) => (sheetNameMatching(sheetNames, written) === oldName ? newName : written));
  if (names.every((name, index) => name === prefix.names[index])) return null;
  return prefix.quoted || names.some(needsQuotes) ? quotedName(names.join(":")) : names.join(prefix.separator);
}

/** `formula` with every reference to the sheet `oldName` (one of `sheetNames`, the workbook's sheets before
 *  the rename) naming `newName` instead; the formula as it was when none does. */
export function withSheetRenamed(formula: string, sheetNames: readonly string[], oldName: string, newName: string): string {
  const tokens = formulaTokens(formula);
  const out: string[] = [];
  let index = 0;
  while (index < tokens.length) {
    const prefix = prefixAt(tokens, index);
    const renamed = prefix === null ? null : renamedPrefix(prefix, sheetNames, oldName, newName);
    const length = prefix === null || renamed === null ? 1 : prefix.length;
    out.push(
      renamed ??
        tokens
          .slice(index, index + length)
          .map((token) => token.text)
          .join(""),
    );
    index += length;
  }
  return out.join("");
}
