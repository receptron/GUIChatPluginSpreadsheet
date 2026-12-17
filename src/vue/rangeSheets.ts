/**
 * Which sheet each end of a range (`:`) is on, and where a printed range needs a bracket to keep that. Written bare, a
 * sheet prefix covers both ends (`Data!A1:B2` is one reference on Data); with a bracket between the ends
 * (`(Data!A1):B2`, `Data!A1:(B2)`) a right end naming no sheet is on the formula's own sheet. Pure; walks a chain of
 * ranges in a loop, so a long one cannot overflow the stack.
 */

import { nodesOf, type BinaryNode, type ColumnNode, type FormulaNode, type RowNode, type SheetPrefix } from "./excelFormulaAst";

const isRange = (node: FormulaNode): node is BinaryNode => node.kind === "binary" && node.operator === ":";
const isLine = (node: FormulaNode): node is ColumnNode | RowNode => node.kind === "column" || node.kind === "row";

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

/** Whether a range, printed bare, reads back as another: a left side ending in a relative whole column naming no sheet
 *  before a right end naming one (`(Data!A:B):Data!C` prints as `Data!A:B:Data!C`, whose `B:Data!C` reads as a 3-D span;
 *  `$B` cannot name a sheet). */
export function readsAsSheetSpan({ left, right }: BinaryNode): boolean {
  const lastEnd = isRange(left) ? left.right : left;
  const opensSpan = (right.kind === "cell" || isLine(right)) && right.sheet !== undefined;
  return lastEnd.kind === "column" && !lastEnd.absolute && lastEnd.sheet === undefined && opensSpan;
}

/** Whether any range of `root`, printed bare, reads back as another (readsAsSheetSpan). */
export const holdsSheetSpanReading = (root: FormulaNode): boolean => nodesOf(root).some((node) => isRange(node) && readsAsSheetSpan(node));

/** Which operand of a range the printer brackets to keep it set apart: none for a range not set apart; its right end,
 *  or its left when that right end is a whole column or row, which in brackets would read as a name or a number. */
export function rangeBracket(range: BinaryNode): "left" | "right" | "none" {
  if (range.apart !== true) return "none";
  return isLine(range.right) ? "left" : "right";
}
