/**
 * A reading position in a formula's tokens, for the recursive-descent parser. Spaces are layout
 * except where the parser asks whether one stood (Excel's intersection operator). Pure.
 */

import { formulaTokens, isOther, type FormulaToken } from "agentcalc/internal/formulaTokens";
import type { FormulaNode } from "./excelFormulaAst";

/** How the text is spelled: as a user types it, or as a file stores it (`_xlfn.XLOOKUP`). */
export type FormulaSpelling = "typed" | "stored";

export interface FormulaCursor {
  readonly tokens: readonly FormulaToken[];
  readonly spelling: FormulaSpelling;
  at: number;
  /** Where each node's text starts, as a token index, when the caller asks for it. */
  readonly starts?: Map<FormulaNode, number>;
}

/** Thrown where the text breaks Excel's grammar; the parser answers null for it. */
export class FormulaSyntaxError extends Error {}

const LAYOUT = /^[ \t\r\n]$/;

export const cursorOver = (text: string, spelling: FormulaSpelling, starts?: Map<FormulaNode, number>): FormulaCursor => ({
  tokens: formulaTokens(text),
  spelling,
  at: 0,
  ...(starts && { starts }),
});

const isLayout = (token: FormulaToken | undefined): boolean => token?.kind === "other" && LAYOUT.test(token.text);

/** Whether the token at the cursor is a space, a tab or a line break. */
export const atLayout = (cursor: FormulaCursor): boolean => isLayout(cursor.tokens[cursor.at]);

/** Where the next token past any layout stands. */
function significantIndex(cursor: FormulaCursor): number {
  let index = cursor.at;
  while (isLayout(cursor.tokens[index])) index += 1;
  return index;
}

/** The next token past any layout, the cursor left where it is; undefined at the end. */
export const peek = (cursor: FormulaCursor): FormulaToken | undefined => cursor.tokens[significantIndex(cursor)];

/** The index of the next token past any layout, the cursor left where it is. */
export const nextIndex = (cursor: FormulaCursor): number => significantIndex(cursor);

/** `node`, its text recorded as starting at token `at` when the cursor records starts. */
export function startingAt<T extends FormulaNode>(cursor: FormulaCursor, node: T, at: number): T {
  cursor.starts?.set(node, at);
  return node;
}

/** Moves the cursor past any layout. */
export function skipLayout(cursor: FormulaCursor): void {
  cursor.at = significantIndex(cursor);
}

/** The token right at the cursor, layout not skipped. */
export const touching = (cursor: FormulaCursor): FormulaToken | undefined => cursor.tokens[cursor.at];

export const nextIs = (cursor: FormulaCursor, char: string): boolean => isOther(peek(cursor), char);

/** Steps past `char` when it comes next, answering whether it did. */
export function takeIf(cursor: FormulaCursor, char: string): boolean {
  if (!nextIs(cursor, char)) return false;
  cursor.at = significantIndex(cursor) + 1;
  return true;
}

export function expect(cursor: FormulaCursor, char: string): void {
  if (!takeIf(cursor, char)) throw new FormulaSyntaxError(`expected ${char}`);
}

/** The next token, stepped past; throws at the end. */
export function take(cursor: FormulaCursor): FormulaToken {
  skipLayout(cursor);
  const token = touching(cursor);
  if (token === undefined) throw new FormulaSyntaxError("unexpected end");
  cursor.at += 1;
  return token;
}
