/**
 * A formula as Excel's grammar reads it. Brackets that only group are not nodes: the printer writes
 * them back where precedence needs them. Names of functions are in capitals, without a file's prefix.
 */

/** The sheet a reference names: one sheet, or a 3-D span from `first` to `last`. */
export interface SheetPrefix {
  first: string;
  last?: string;
}

interface Located {
  sheet?: SheetPrefix;
}

export interface CellNode extends Located {
  kind: "cell";
  column: string;
  row: number;
  columnAbsolute: boolean;
  rowAbsolute: boolean;
}

/** A whole column, read only as an end of a range (`A:C`). */
export interface ColumnNode extends Located {
  kind: "column";
  column: string;
  absolute: boolean;
}

/** A whole row, read only as an end of a range (`1:3`). */
export interface RowNode extends Located {
  kind: "row";
  row: number;
  absolute: boolean;
}

/** Any other word: a defined name, a LET name, a reference past the grid. */
export interface NameNode extends Located {
  kind: "name";
  name: string;
}

export interface NumberNode {
  kind: "number";
  text: string;
}

export interface TextNode {
  kind: "text";
  value: string;
}

export interface BooleanNode {
  kind: "boolean";
  value: boolean;
}

export interface ErrorNode {
  kind: "error";
  code: string;
}

/** An argument left empty (`IF(A1,,1)`). */
export interface MissingNode {
  kind: "missing";
}

export interface CallNode {
  kind: "call";
  name: string;
  args: FormulaNode[];
}

/** A call on what an expression answers (`LAMBDA(x,x)(1)`). */
export interface InvokeNode {
  kind: "invoke";
  callee: FormulaNode;
  args: FormulaNode[];
}

export type PrefixOperator = "+" | "-" | "@";

export interface PrefixNode {
  kind: "prefix";
  operator: PrefixOperator;
  operand: FormulaNode;
}

export interface PercentNode {
  kind: "percent";
  operand: FormulaNode;
}

/** The range a formula spills into, written `A1#`. */
export interface SpillNode {
  kind: "spill";
  operand: FormulaNode;
}

/** `:` a range, `" "` an intersection, `","` a union (only inside brackets). */
export type ReferenceOperator = ":" | " " | ",";
export type ValueOperator = "^" | "*" | "/" | "+" | "-" | "&" | "=" | "<>" | "<" | ">" | "<=" | ">=";
export type BinaryOperator = ReferenceOperator | ValueOperator;

export interface BinaryNode {
  kind: "binary";
  operator: BinaryOperator;
  left: FormulaNode;
  right: FormulaNode;
  /** A range written with a bracket between its ends (`(Data!A1):B2`): its right end, naming no sheet, is on the
   *  formula's own sheet rather than the left end's (rangeSheets.ts). */
  apart?: true;
}

/** An array constant; each element a number (a sign may lead it), text, a boolean or an error. */
export interface ArrayNode {
  kind: "array";
  rows: FormulaNode[][];
}

export type ReferenceNode = CellNode | ColumnNode | RowNode | NameNode;

export type FormulaNode =
  | ReferenceNode
  | NumberNode
  | TextNode
  | BooleanNode
  | ErrorNode
  | MissingNode
  | CallNode
  | InvokeNode
  | PrefixNode
  | PercentNode
  | SpillNode
  | BinaryNode
  | ArrayNode;

/** Whether a spill's operand is one cell, on one sheet or none: what `_xlfn.ANCHORARRAY` takes. */
export const isAnchorCell = (node: FormulaNode): node is CellNode => node.kind === "cell" && node.sheet?.last === undefined;

/** The nodes directly under `node`, in written order. */
export function childrenOf(node: FormulaNode): FormulaNode[] {
  switch (node.kind) {
    case "call":
      return node.args;
    case "invoke":
      return [node.callee, ...node.args];
    case "prefix":
    case "percent":
    case "spill":
      return [node.operand];
    case "binary":
      return [node.left, node.right];
    case "array":
      return node.rows.flat();
    default:
      return [];
  }
}

/** `node` with each leaf under it (a node without children: a reference, a name, a constant) replaced by `leaf` of it. */
export function withLeavesMapped(node: FormulaNode, leaf: (node: FormulaNode) => FormulaNode): FormulaNode {
  const mapped = (child: FormulaNode): FormulaNode => withLeavesMapped(child, leaf);
  switch (node.kind) {
    case "call":
      return { ...node, args: node.args.map(mapped) };
    case "invoke":
      return { ...node, callee: mapped(node.callee), args: node.args.map(mapped) };
    case "prefix":
    case "percent":
    case "spill":
      return { ...node, operand: mapped(node.operand) };
    case "binary":
      return { ...node, left: mapped(node.left), right: mapped(node.right) };
    case "array":
      return { ...node, rows: node.rows.map((row) => row.map(mapped)) };
    default:
      return leaf(node);
  }
}

/** Every node of the tree, `root` first. Iterative, so a deep tree cannot overflow the stack. */
export function nodesOf(root: FormulaNode): FormulaNode[] {
  const nodes: FormulaNode[] = [];
  const pending: FormulaNode[] = [root];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    nodes.push(node);
    pending.push(...childrenOf(node).toReversed());
  }
  return nodes;
}
