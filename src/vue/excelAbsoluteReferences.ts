/**
 * A parsed formula with every cell, column and row reference made absolute, as an Excel defined name must be written
 * to read the cells this engine reads: the engine writes a name's definition into a formula as it is, while Excel
 * reads a relative reference in a name from the cell that uses it. Pure.
 */

import { withLeavesMapped, type FormulaNode } from "./excelFormulaAst";

/** `node` made absolute when it is a cell, column or row reference. */
function absoluteLeaf(node: FormulaNode): FormulaNode {
  if (node.kind === "cell") return { ...node, columnAbsolute: true, rowAbsolute: true };
  return node.kind === "column" || node.kind === "row" ? { ...node, absolute: true } : node;
}

/** `node` with each reference under it absolute (`A1` as `$A$1`, `B:B` as `$B:$B`). */
export const withReferencesAbsolute = (node: FormulaNode): FormulaNode => withLeavesMapped(node, absoluteLeaf);
