/**
 * The hint shown while a call's arguments are typed: one of the function's own examples, the argument
 * the caret is in marked, and its description. The registry has no argument names, so an example's
 * arguments stand for them. Pure.
 */

import { parseFunctionArgs } from "agentcalc/internal/expressionText";
import { formulaTokens, isOther, type FormulaToken } from "agentcalc/internal/formulaTokens";

/** What the registry says of a function, as far as the hint uses it. */
export interface FunctionHelp {
  name: string;
  description?: string | undefined;
  examples?: readonly string[] | undefined;
}

/** The call written out in three parts, `active` the argument the caret is in ("" past the example's). */
export interface ArgumentHint {
  before: string;
  active: string;
  after: string;
  description: string;
}

const DEPTH_CHANGES: Readonly<Record<string, number>> = { "(": 1, ")": -1 };

const depthChange = (token: FormulaToken): number => (token.kind === "other" ? (DEPTH_CHANGES[token.text] ?? 0) : 0);

/** The parenthesis depth after each token, counted from `tokens`' start. */
const runningDepths = (tokens: readonly FormulaToken[]): number[] =>
  tokens.reduce<number[]>((depths, token) => {
    depths.push((depths.at(-1) ?? 0) + depthChange(token));
    return depths;
  }, []);

/** The tokens of the call's arguments, from `open` (its `(`) to its own `)` or the end. */
function argumentTokens(tokens: readonly FormulaToken[], open: number): readonly FormulaToken[] {
  const closing = runningDepths(tokens.slice(open)).indexOf(0);
  return tokens.slice(open + 1, closing === -1 ? undefined : open + closing);
}

/** The arguments `example` hands its first call of `name`, or null when it has none. */
export function exampleArguments(example: string, name: string): string[] | null {
  const tokens = formulaTokens(example);
  const at = tokens.findIndex((token, index) => token.kind === "word" && token.text.toUpperCase() === name && isOther(tokens[index + 1], "("));
  if (at === -1) return null;
  const inner = argumentTokens(tokens, at + 1)
    .map((token) => token.text)
    .join("");
  return inner.trim() === "" ? [] : parseFunctionArgs(inner);
}

/** The example arguments reaching `argumentIndex` first, else the longest; null when no example calls `name`. */
function chosenArguments(help: FunctionHelp, argumentIndex: number): string[] | null {
  const name = help.name.toUpperCase();
  const calls = (help.examples ?? []).map((example) => exampleArguments(example, name)).filter((args): args is string[] => args !== null);
  const reaching = calls.find((args) => args.length > argumentIndex);
  return reaching ?? calls.reduce<string[] | null>((longest, args) => (longest === null || args.length > longest.length ? args : longest), null);
}

const joined = (args: readonly string[]): string => args.join(", ");

/** The hint for the caret in argument `argumentIndex` (from 0) of a call of the function `help` describes. */
export function argumentHint(help: FunctionHelp, argumentIndex: number): ArgumentHint {
  const description = help.description ?? "";
  const args = chosenArguments(help, argumentIndex);
  if (args === null) return { before: `${help.name}(`, active: "", after: "…)", description };
  if (argumentIndex >= args.length) return { before: `${help.name}(${joined(args)}`, active: "", after: ")", description };
  const leading = joined(args.slice(0, argumentIndex));
  const trailing = joined(args.slice(argumentIndex + 1));
  return {
    before: `${help.name}(${leading}${argumentIndex > 0 ? ", " : ""}`,
    active: args[argumentIndex] ?? "",
    after: `${trailing === "" ? "" : ", "}${trailing})`,
    description,
  };
}
