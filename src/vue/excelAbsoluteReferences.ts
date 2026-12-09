/**
 * A parsed formula with every cell, column and row reference made absolute, as an Excel defined name must be written
 * to read the cells this engine reads: the engine writes a name's definition into a formula as it is, while Excel
 * reads a relative reference in a name from the cell that uses it. Pure.
 */

import type { FormulaNode } from "./excelFormulaAst";

/** `node` with each reference under it absolute (`A1` as `$A$1`, `B:B` as `$B:$B`). */
export function withReferencesAbsolute(node: FormulaNode): FormulaNode {
  switch (node.kind) {
    case "cell":
      return { ...node, columnAbsolute: true, rowAbsolute: true };
    case "column":
    case "row":
      return { ...node, absolute: true };
    case "call":
      return { ...node, args: node.args.map(withReferencesAbsolute) };
    case "invoke":
      return { ...node, callee: withReferencesAbsolute(node.callee), args: node.args.map(withReferencesAbsolute) };
    case "prefix":
    case "percent":
    case "spill":
      return { ...node, operand: withReferencesAbsolute(node.operand) };
    case "binary":
      return { ...node, left: withReferencesAbsolute(node.left), right: withReferencesAbsolute(node.right) };
    case "array":
      return { ...node, rows: node.rows.map((row) => row.map(withReferencesAbsolute)) };
    default:
      return node;
  }
}
