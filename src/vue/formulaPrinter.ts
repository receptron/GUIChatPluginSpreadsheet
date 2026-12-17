/**
 * A parsed formula printed in a file's formula language, with brackets only where precedence needs them. The
 * language (a dialect) decides how names, references, constants and separators are spelled: Excel's stored syntax
 * (excelFormulaPrinter.ts) or OpenFormula (odsFormulaWrite.ts). Pure.
 */

import { isAnchorCell, type BinaryNode, type BinaryOperator, type CellNode, type FormulaNode, type ReferenceNode } from "./excelFormulaAst";
import { joinedLinks, leftEndOf, rangeChain } from "./rangeChain";
import { rangeBracket } from "./rangeSheets";

/** How one file's formula language spells what the tree holds. A part it cannot say throws UnwritableFormula. */
export interface FormulaDialect {
  /** The name a call to `name` (in capitals, without a prefix) is stored under. */
  callName: (name: string) => string;
  argumentSeparator: string;
  /** Between the elements of an array constant's row, and between its rows. */
  arrayColumnSeparator: string;
  arrayRowSeparator: string;
  operator: (operator: BinaryOperator) => string;
  number: (text: string) => string;
  boolean: (value: boolean, inArray: boolean) => string;
  reference: (node: ReferenceNode) => string;
  /** A range of two references written as one, or null to write `:` between them. */
  range: (left: FormulaNode, right: FormulaNode) => string | null;
  /** The range a formula at `cell` spills into, written `A1#` in Excel. */
  anchoredSpill: (cell: CellNode, printed: string) => string;
  /** A spill of anything but one cell. */
  otherSpill: (printedOperand: string) => string;
}

/** A formula a dialect cannot write. */
export class UnwritableFormula extends Error {}

// How tightly each operator binds, as Excel's grammar reads them; an atom binds tightest.
const ATOM = 100;
const SPILL = 90;
const PREFIX = 70;
const PERCENT = 60;
const BINDING: Readonly<Record<BinaryOperator, number>> = {
  ":": 80,
  " ": 75,
  ",": ATOM,
  "^": 50,
  "*": 40,
  "/": 40,
  "+": 30,
  "-": 30,
  "&": 20,
  "=": 10,
  "<>": 10,
  "<": 10,
  ">": 10,
  "<=": 10,
  ">=": 10,
};

function bindingOf(node: FormulaNode): number {
  if (node.kind === "binary") return BINDING[node.operator];
  if (node.kind === "prefix") return PREFIX;
  return node.kind === "percent" ? PERCENT : ATOM;
}

/** The operators and right operands down the left side of a chain that binds alike (`1+2-3`), innermost first, and
 *  the leftmost operand: walked in a loop, so a long chain cannot overflow the stack. */
function leftChain(node: BinaryNode): { leftmost: FormulaNode; links: BinaryNode[] } {
  const links: BinaryNode[] = [node];
  const binding = BINDING[node.operator];
  for (let left = node.left; left.kind === "binary" && left.operator !== "," && BINDING[left.operator] === binding; left = left.left) links.push(left);
  return { leftmost: links[links.length - 1]?.left ?? node.left, links: links.toReversed() };
}

/** `root` printed in `dialect`'s language. Throws UnwritableFormula for a part the dialect cannot say. */
export function printFormula(root: FormulaNode, dialect: FormulaDialect): string {
  /** `node` printed, in brackets when it binds looser than `binding` (or as loosely, on an operator's right). */
  function operand(node: FormulaNode, binding: number, onRight = false): string {
    const own = bindingOf(node);
    const printed = printNode(node);
    return own < binding || (onRight && own === binding) ? `(${printed})` : printed;
  }

  const argumentList = (args: readonly FormulaNode[]): string => `(${args.map(printNode).join(dialect.argumentSeparator)})`;

  function printBinary(node: BinaryNode): string {
    if (node.operator === ",") return `(${printNode(node.left)}${dialect.operator(",")}${printNode(node.right)})`;
    if (node.operator === ":") return printRangeChain(node);
    const binding = BINDING[node.operator];
    const { leftmost, links } = leftChain(node);
    const tail = links.map((link) => `${dialect.operator(link.operator)}${operand(link.right, binding, true)}`);
    return `${operand(leftmost, binding)}${tail.join("")}`;
  }

  /** A chain of ranges, each link the dialect writes as one reference (`[.3:.8]`) in place of its two ends, and a
   *  bracket kept where one sets an end apart from the sheet of the end before it. */
  function printRangeChain(top: BinaryNode): string {
    const binding = BINDING[":"];
    const chain = rangeChain(top);
    const joins = joinedLinks(chain);
    const joined = chain.links.map((link, index) => (joins[index] === true ? dialect.range(leftEndOf(chain, index), link.right) : null));
    return chain.links.reduce(
      (before, link, index) => {
        if (joined[index] !== null) return before;
        const bracket = rangeBracket(link);
        const left = bracket === "left" ? `(${before})` : before;
        const right = joined[index + 1] ?? (bracket === "right" ? `(${printNode(link.right)})` : operand(link.right, binding, true));
        return `${left}${dialect.operator(":")}${right}`;
      },
      joined[0] ?? operand(chain.leftmost, binding),
    );
  }

  /** A range the dialect writes as one reference, or the operator chain otherwise. */
  const printRange = (node: BinaryNode): string =>
    node.operator === ":" && node.apart !== true ? (dialect.range(node.left, node.right) ?? printBinary(node)) : printBinary(node);

  /** A run of signs, printed in a loop so a long run cannot overflow the stack; an `@` in it is stored as the call it
   *  stands for, `SINGLE(…)`, as Excel stores it in a dynamic-array formula. */
  function printPrefixed(node: FormulaNode): string {
    const operators: string[] = [];
    let inner = node;
    while (inner.kind === "prefix" && inner.operator !== "@") {
      operators.push(inner.operator);
      inner = inner.operand;
    }
    const printed = inner.kind === "prefix" ? `${dialect.callName("SINGLE")}(${printNode(inner.operand)})` : operand(inner, PREFIX);
    return `${operators.join("")}${printed}`;
  }

  function printPercent(node: FormulaNode): string {
    const signs: string[] = [];
    let inner = node;
    while (inner.kind === "percent") {
      signs.push("%");
      inner = inner.operand;
    }
    return `${operand(inner, PERCENT)}${signs.join("")}`;
  }

  /** A call on an expression's answer; a callee that would read as a call's name is bracketed. */
  function printInvoke(callee: FormulaNode, args: readonly FormulaNode[]): string {
    const named = callee.kind === "call" || callee.kind === "invoke" || ((callee.kind === "cell" || callee.kind === "name") && callee.sheet !== undefined);
    return `${named ? printNode(callee) : `(${printNode(callee)})`}${argumentList(args)}`;
  }

  const printSpill = (node: FormulaNode): string =>
    isAnchorCell(node) ? dialect.anchoredSpill(node, printNode(node)) : dialect.otherSpill(operand(node, SPILL));

  const printArray = (rows: readonly (readonly FormulaNode[])[]): string =>
    `{${rows.map((row) => row.map(printElement).join(dialect.arrayColumnSeparator)).join(dialect.arrayRowSeparator)}}`;

  const printElement = (node: FormulaNode): string => (node.kind === "boolean" ? dialect.boolean(node.value, true) : printNode(node));

  function printNode(node: FormulaNode): string {
    switch (node.kind) {
      case "number":
        return dialect.number(node.text);
      case "text":
        return `"${node.value.replaceAll('"', '""')}"`;
      case "boolean":
        return dialect.boolean(node.value, false);
      case "error":
        return node.code;
      case "missing":
        return "";
      case "call":
        return `${dialect.callName(node.name)}${argumentList(node.args)}`;
      default:
        return printCompound(node);
    }
  }

  function printCompound(node: FormulaNode): string {
    if (node.kind === "binary") return printRange(node);
    if (node.kind === "prefix") return printPrefixed(node);
    if (node.kind === "percent") return printPercent(node);
    if (node.kind === "spill") return printSpill(node.operand);
    if (node.kind === "invoke") return printInvoke(node.callee, node.args);
    if (node.kind === "array") return printArray(node.rows);
    return node.kind === "cell" || node.kind === "column" || node.kind === "row" || node.kind === "name" ? dialect.reference(node) : "";
  }

  return printNode(root);
}
