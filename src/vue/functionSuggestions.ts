/**
 * Function-name completion while a formula is typed: the name being typed at the caret, the functions
 * it could start, and the formula once one is picked. Pure.
 */

import { formulaTokens, isOther, type FormulaToken } from "agentcalc/internal/formulaTokens";

/** The part of a formula holding a name being typed: from `start` to `end`, `prefix` the part before the caret. */
export interface TypedName {
  start: number;
  end: number;
  prefix: string;
}

/** How many candidates the list shows at once. */
export const MAX_SUGGESTIONS = 10;

// What a function name may be while it is typed: `STDEV.` is on its way to `STDEV.S`.
const PARTIAL_NAME = /^[A-Z][A-Z0-9_.]*$/i;
const NAME_TAIL = /^[A-Z0-9_.]*/i;

// A name follows an operator, a parenthesis, a separator, a space or the `=`; after a sheet's `!` or a
// range's `:` the word is a cell reference being typed.
const startsAName = (previous: FormulaToken | undefined): boolean => previous?.kind === "other" && !isOther(previous, "!") && !isOther(previous, ":");

/** The name being typed where `caret` stands in `formula`, or null where none is. */
export function typedNameAt(formula: string, caret: number): TypedName | null {
  if (!formula.startsWith("=") || !Number.isInteger(caret) || caret < 1 || caret > formula.length) return null;
  const tokens = formulaTokens(formula.slice(0, caret));
  const word = tokens.at(-1);
  if (word?.kind !== "word" || !PARTIAL_NAME.test(word.text) || !startsAName(tokens.at(-2))) return null;
  const tail = NAME_TAIL.exec(formula.slice(caret))?.[0] ?? "";
  return { start: caret - word.text.length, end: caret + tail.length, prefix: word.text };
}

/** The names among `names` that `prefix` starts, in any case, sorted; at most MAX_SUGGESTIONS. */
export function suggestFunctions(names: readonly string[], prefix: string): string[] {
  const wanted = prefix.toUpperCase();
  if (wanted === "") return [];
  return names
    .filter((name) => name.toUpperCase().startsWith(wanted))
    .toSorted()
    .slice(0, MAX_SUGGESTIONS);
}

/** `formula` with the typed name replaced by `name` and its opening parenthesis, and where the caret goes. */
export function withSuggestionAccepted(formula: string, typed: TypedName, name: string): { formula: string; caret: number } {
  const after = formula.slice(typed.end);
  const call = after.startsWith("(") ? name : `${name}(`;
  return { formula: `${formula.slice(0, typed.start)}${call}${after}`, caret: typed.start + name.length + 1 };
}
