/**
 * Which sheet each end of a range (`:`) is on, and where a printed range needs a bracket to keep that. Written bare, a
 * sheet prefix covers both ends (`Data!A1:B2` is one reference on Data); with a bracket between the ends
 * (`(Data!A1):B2`, `Data!A1:(B2)`) a right end naming no sheet is on the formula's own sheet. Pure; walks a chain of
 * ranges in a loop, so a long one cannot overflow the stack.
 */

import type { BinaryNode, FormulaNode, SheetPrefix } from "./excelFormulaAst";

const isRange = (node: FormulaNode): node is BinaryNode => node.kind === "binary" && node.operator === ":";
const isLine = (node: FormulaNode): boolean => node.kind === "column" || node.kind === "row";

/** The left end of a range, or `node` itself when it is none. */
function leftmostEnd(node: FormulaNode): FormulaNode {
  let end = node;
  while (isRange(end)) end = end.left;
  return end;
}

/** The sheet a cell, column or row names, or a range by its left end; undefined for anything else. */
export function sheetOf(node: FormulaNode): SheetPrefix | undefined {
  const end = leftmostEnd(node);
  return end.kind === "cell" || end.kind === "column" || end.kind === "row" ? end.sheet : undefined;
}

/** Whether `node` is a reference that names no sheet: a cell, column or row, or a range starting with one. */
function isUnsheetedEnd(node: FormulaNode): boolean {
  const end = leftmostEnd(node);
  return (end.kind === "cell" || isLine(end)) && sheetOf(end) === undefined;
}

/** Whether a range from `left` to `right`, with a bracket around either (`bracketed`), leaves `right` on the formula's
 *  own sheet where written bare it would be on the sheet `left` names. */
export const isSetApart = (left: FormulaNode, right: FormulaNode, bracketed: boolean): boolean =>
  bracketed && sheetOf(left) !== undefined && isUnsheetedEnd(right);

/** Whether a range's ends are on one sheet: its right end names none and is on the left end's (not set apart), or
 *  names the one sheet its left end names (`Data!B:Data!B`). */
export function isOneSheetRange({ left, right, apart }: BinaryNode): boolean {
  const rightSheet = sheetOf(right);
  if (rightSheet === undefined) return apart !== true;
  const leftSheet = sheetOf(left);
  return rightSheet.last === undefined && leftSheet?.last === undefined && leftSheet?.first === rightSheet.first;
}

/** Which operand of a range the printer brackets to keep it set apart: none for a range not set apart; its right end,
 *  or its left when that right end is a whole column or row, which in brackets would read as a name or a number. */
export function rangeBracket(range: BinaryNode): "left" | "right" | "none" {
  if (range.apart !== true) return "none";
  return isLine(range.right) ? "left" : "right";
}
