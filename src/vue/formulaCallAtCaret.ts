/**
 * The call a formula's caret stands in, and which of its arguments: what an argument hint shows while
 * a formula is typed. Read from the tokens before the caret, so quoted text and sheet names hide their
 * commas, a grouping parenthesis or an array constant keeps its own separators, and an unfinished or
 * malformed formula answers what has been read so far. Pure.
 */

import { formulaTokens, isOther, type FormulaToken } from "agentcalc/internal/formulaTokens";

export interface CallAtCaret {
  /** The function's name, upper-cased as the registry keys it. */
  name: string;
  /** Which argument the caret is in, from 0. */
  argumentIndex: number;
}

type Frame = { kind: "call"; name: string; argumentIndex: number } | { kind: "group" } | { kind: "array" };

// Excel's argument separator; `;` is the one locales with a decimal comma type.
const ARGUMENT_SEPARATORS = [",", ";"];

const opened = (previous: FormulaToken | undefined): Frame =>
  previous?.kind === "word" ? { kind: "call", name: previous.text.toUpperCase(), argumentIndex: 0 } : { kind: "group" };

// A closer ends the innermost frame only when it is the one that frame opened with; a stray one is ignored.
const closes = (token: FormulaToken, frame: Frame | undefined): boolean => frame !== undefined && isOther(token, frame.kind === "array" ? "}" : ")");

const isSeparator = (token: FormulaToken): boolean => ARGUMENT_SEPARATORS.some((separator) => isOther(token, separator));

/** `frames` after reading `token`, `previous` the token right before it (a call's name touches its `(`). */
function read(frames: Frame[], token: FormulaToken, previous: FormulaToken | undefined): void {
  const innermost = frames.at(-1);
  if (isOther(token, "(")) frames.push(opened(previous));
  else if (isOther(token, "{")) frames.push({ kind: "array" });
  else if (closes(token, innermost)) frames.pop();
  else if (isSeparator(token) && innermost?.kind === "call") innermost.argumentIndex += 1;
}

const isCall = (frame: Frame): frame is Extract<Frame, { kind: "call" }> => frame.kind === "call";

const isCaretIn = (formula: string, caret: number): boolean => formula.startsWith("=") && Number.isInteger(caret) && caret >= 1 && caret <= formula.length;

/** The innermost call `caret` (a position in `formula`, as an input's selection gives it) stands in,
 *  or null outside every call or when `formula` is not a formula. */
export function callAtCaret(formula: string, caret: number): CallAtCaret | null {
  if (!isCaretIn(formula, caret)) return null;
  const tokens = formulaTokens(formula.slice(1, caret));
  const frames: Frame[] = [];
  tokens.forEach((token, index) => read(frames, token, tokens[index - 1]));
  const call = frames.findLast(isCall);
  return call === undefined ? null : { name: call.name, argumentIndex: call.argumentIndex };
}
