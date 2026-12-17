/**
 * Which sheet each end of a range (`:`) is on. Written bare, a sheet prefix covers both ends (`Data!A1:B2` is one
 * reference on Data); with a bracket between the ends (`(Data!A1):B2`, `Data!A1:(B2)`) a right end naming no sheet is
 * on the formula's own sheet. Pure.
 */

import type { BinaryNode, FormulaNode, SheetPrefix } from "./excelFormulaAst";

/** The sheet a cell, column, row or range names (a range by its left end); undefined for anything else. */
export function sheetOf(node: FormulaNode): SheetPrefix | undefined {
  if (node.kind === "cell" || node.kind === "column" || node.kind === "row") return node.sheet;
  return node.kind === "binary" && node.operator === ":" ? sheetOf(node.left) : undefined;
}

/** Whether `node` is a reference that names no sheet: a cell, column or row, or a range starting with one. */
const isUnsheetedEnd = (node: FormulaNode): boolean =>
  node.kind === "cell" || node.kind === "column" || node.kind === "row"
    ? node.sheet === undefined
    : node.kind === "binary" && node.operator === ":" && isUnsheetedEnd(node.left);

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
