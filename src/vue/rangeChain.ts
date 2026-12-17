/**
 * A chain of ranges (`3:8:2`, `A1:3:4`) split into references as Excel's grammar splits it and LibreOffice writes it: a
 * whole column or row joins the next end of its kind into one reference (`3:8`), and an end left over stands alone
 * (`2`). Pure; walks a chain in a loop, so a long one cannot overflow the stack.
 */

import type { BinaryNode, ColumnNode, FormulaNode, RowNode } from "./excelFormulaAst";

const isRange = (node: FormulaNode): node is BinaryNode => node.kind === "binary" && node.operator === ":";
const isLine = (node: FormulaNode): node is ColumnNode | RowNode => node.kind === "column" || node.kind === "row";

/** A chain's first end and its links, left to right: each link joins the end before it to its own right end. */
export interface RangeChain {
  leftmost: FormulaNode;
  links: BinaryNode[];
}

/** The chain of ranges `top` closes. */
export function rangeChain(top: BinaryNode): RangeChain {
  const links: BinaryNode[] = [top];
  let leftmost = top.left;
  while (isRange(leftmost)) {
    links.push(leftmost);
    leftmost = leftmost.left;
  }
  return { leftmost, links: links.toReversed() };
}

/** The end before link `index` of `chain`. */
export const leftEndOf = (chain: RangeChain, index: number): FormulaNode => chain.links[index - 1]?.right ?? chain.leftmost;

/** Whether the ends of link `index` are on one sheet as written: the first link's right end on its left end's sheet or
 *  naming none; a later link's ends naming none, as the sheet a chain starts on is written once, on its first end. */
function namesOneSheet(left: ColumnNode | RowNode, right: ColumnNode | RowNode, index: number): boolean {
  if (index > 0) return left.sheet === undefined && right.sheet === undefined;
  const sameSheet = left.sheet?.first === right.sheet?.first && left.sheet?.last === undefined && right.sheet?.last === undefined;
  return right.sheet === undefined || sameSheet;
}

/** Whether each link joins its two ends into one reference: a whole column or row followed by another of its kind on
 *  one sheet, the link not set apart by a bracket, and its left end not already joined to the end before it. */
export function joinedLinks(chain: RangeChain): boolean[] {
  return chain.links.reduce<boolean[]>((joined, link, index) => {
    const [left, right] = [leftEndOf(chain, index), link.right];
    const lines = isLine(left) && isLine(right) && left.kind === right.kind && namesOneSheet(left, right, index);
    joined.push(joined[index - 1] !== true && link.apart !== true && lines);
    return joined;
  }, []);
}
