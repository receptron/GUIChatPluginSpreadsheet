// Find and replace on a cell's text, as Google Sheets' FindReplaceRequest does it: plain text matched literally or a
// regular expression, any case unless `matchCase`, anywhere in the text unless `matchEntireCell`. A pattern is read as
// REGEXREPLACE reads one (regex-math.ts), runaway ones refused, and its replacement reads `$1` as REGEXREPLACE does.
// A formula is searched only with `includeFormulas`, on its whole text with the `=`. Pure.

import { compiledPattern, regexReplace } from "agentcalc/internal/functions/regex-math";
import { backtracksWithoutEnd } from "agentcalc/internal/functions/regexRunaway";
import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";

export interface ReplaceOptions {
  matchCase: boolean;
  matchEntireCell: boolean;
  searchByRegex: boolean;
  includeFormulas: boolean;
}

/** A text with its matches replaced, and how many there were; null when nothing matched. */
type Replaced = { text: string; count: number } | null;

/** Replaces the matches in one text; a replacement naming a group the pattern lacks is a problem, as REGEXREPLACE's #VALUE!. */
export type Replacer = (text: string) => Replaced | { problem: string };

const REGEX_SYNTAX = /[.*+?^${}()|[\]\\]/gu;

/** Plain text as a pattern matching it literally. */
const literalSource = (text: string): string => text.replace(REGEX_SYNTAX, "\\$&");

const caseFlags = (matchCase: boolean): string => (matchCase ? "gu" : "giu");

/** The pattern `find` asks for, or why it asks for none. */
function patternOf(find: string, options: ReplaceOptions): RegExp | string {
  if (find === "") return '"find" is empty: give the text to look for';
  const base = options.searchByRegex ? compiledPattern(find, !options.matchCase) : new RegExp(literalSource(find), caseFlags(options.matchCase));
  if (base === null) return `"find" is not a regular expression REGEXREPLACE reads, or one that could run without end`;
  if (!options.matchEntireCell) return base;
  const source = `^(?:${base.source})$`;
  return backtracksWithoutEnd(source, base.flags) ? `"find" is a regular expression that could run without end` : new RegExp(source, base.flags);
}

const matchCount = (text: string, pattern: RegExp): number => [...text.matchAll(pattern)].length;

/** The replacer for `find` and `replacement`, or why there is none. */
export function replacerOf(find: string, replacement: string, options: ReplaceOptions): Replacer | string {
  const pattern = patternOf(find, options);
  if (typeof pattern === "string") return pattern;
  return (text) => {
    const count = matchCount(text, pattern);
    if (count === 0) return null;
    if (!options.searchByRegex) return { text: text.replace(pattern, () => replacement), count };
    const replaced = regexReplace(text, pattern, replacement, 0);
    return isSpreadsheetErrorValue(replaced) ? { problem: `"replacement" names a group "find" does not have` } : { text: replaced, count };
  };
}

/** What a replace does to one cell: nothing, a new text, or nothing for the reason given. */
export type CellReplace =
  { kind: "none" } | { kind: "replaced"; text: string; count: number } | { kind: "refused"; reason: string } | { kind: "problem"; problem: string };

/** The cell's searched text and whether it is a formula: a formula's whole text, a constant as written. */
export interface SearchedCell {
  text: string;
  formula: boolean;
}

/** Excel keeps 15 significant digits of a number, and shows it with no more in the formula bar. */
const SHOWN_DIGITS = 15;

/** A stored value as replace searches it: text as written (a formula with its `=`), a number as the formula bar shows
 *  it; null for anything else (a logical value, nothing). */
export function searchedCellOf(value: unknown): SearchedCell | null {
  if (typeof value === "string") return { text: value, formula: value.startsWith("=") };
  if (typeof value === "number" && Number.isFinite(value)) return { text: String(Number(value.toPrecision(SHOWN_DIGITS))), formula: false };
  return null;
}

/** The replace of one cell; `readable` says whether the engine reads a formula text. */
export function cellReplace(cell: SearchedCell, replacer: Replacer, options: ReplaceOptions, readable: (formula: string) => boolean): CellReplace {
  if (cell.formula && !options.includeFormulas) return { kind: "none" };
  const replaced = replacer(cell.text);
  if (replaced === null) return { kind: "none" };
  if (!("text" in replaced)) return { kind: "problem", problem: replaced.problem };
  if (replaced.text === cell.text) return { kind: "none" };
  if (!cell.formula) return replaced.text.startsWith("=") ? { kind: "refused", reason: "it would become a formula" } : { kind: "replaced", ...replaced };
  if (!replaced.text.startsWith("=")) return { kind: "refused", reason: "it would no longer be a formula" };
  if (readable(cell.text) && !readable(replaced.text)) return { kind: "refused", reason: `Excel could not read ${replaced.text}` };
  return { kind: "replaced", ...replaced };
}
