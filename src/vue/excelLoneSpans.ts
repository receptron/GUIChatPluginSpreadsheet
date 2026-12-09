// The 3-D references (`Jan:Mar!A1`) of a formula tree that stand anywhere but as an argument of a function that
// reads one (spanReach.ts). This engine answers such a reference with an error of its own choosing, which Excel need
// not share, so a definition holding one is not written to a file. Pure.

import { isSpanReader } from "../engine/spanReach";
import { childrenOf, type FormulaNode } from "./excelFormulaAst";

/** Whether `node` reads across sheets: a reference whose sheet is a span, or a range with such an end. */
function isSpan(node: FormulaNode): boolean {
  if ("sheet" in node && node.sheet?.last !== undefined) return true;
  return node.kind === "binary" && node.operator === ":" && childrenOf(node).some(isSpan);
}

/** Whether a 3-D reference stands under `node` (whose parent is `parent`) but as a span reader's argument. */
function holdsLoneSpanUnder(node: FormulaNode, parent: FormulaNode | null): boolean {
  if (isSpan(node)) return !(parent?.kind === "call" && isSpanReader(parent.name.toUpperCase()));
  return childrenOf(node).some((child) => holdsLoneSpanUnder(child, node));
}

/** Whether a 3-D reference stands in `root` anywhere but as an argument of a function that reads one. */
export const holdsLoneSpan = (root: FormulaNode): boolean => holdsLoneSpanUnder(root, null);
