/**
 * A parsed formula written as an Excel file stores it: newer functions under `_xlfn.` (and
 * `_xlfn._xlws.`), a spill of a cell as `_xlfn.ANCHORARRAY(A1)`, references in capitals, sheet names
 * quoted where Excel needs quotes, and brackets only where precedence needs them. Pure.
 */

import { isAnchorCell, type BinaryOperator, type FormulaNode, type SheetPrefix } from "./excelFormulaAst";
import { PREFIXED_FUNCTION_NAMES, WORKSHEET_ONLY_FUNCTION_NAMES } from "./excelFunctionNames";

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

// A sheet name Excel writes bare: a name's spelling, and not one it could read as a cell, an R1C1
// reference or a boolean.
const PLAIN_SHEET_NAME = /^[\p{L}_][\p{L}\p{N}_.]*$/u;
const READS_AS_SOMETHING_ELSE = /^(?:[A-Za-z]{1,3}\d+|[Rr]\d*(?:[Cc]\d*)?|[Cc]\d*|TRUE|FALSE)$/i;

const needsQuotes = (name: string): boolean => !PLAIN_SHEET_NAME.test(name) || READS_AS_SOMETHING_ELSE.test(name);

/** A sheet prefix with its `!`; a span that needs quotes is quoted whole (`'Q 1:Q 2'!`), as Excel writes it. */
function sheetPrefix(sheet: SheetPrefix | undefined): string {
  if (sheet === undefined) return "";
  const names = sheet.last === undefined ? [sheet.first] : [sheet.first, sheet.last];
  const joined = names.join(":");
  return names.some(needsQuotes) ? `'${joined.replaceAll("'", "''")}'!` : `${joined}!`;
}

/** The name a call to `name` is stored under: `_xlfn._xlws.` for worksheet-only functions, `_xlfn.` for newer ones. */
export function storedCallName(name: string): string {
  if (WORKSHEET_ONLY_FUNCTION_NAMES.has(name)) return `_xlfn._xlws.${name}`;
  return PREFIXED_FUNCTION_NAMES.has(name) ? `_xlfn.${name}` : name;
}

function bindingOf(node: FormulaNode): number {
  if (node.kind === "binary") return BINDING[node.operator];
  if (node.kind === "prefix") return PREFIX;
  return node.kind === "percent" ? PERCENT : ATOM;
}

/** `node` printed, in brackets when it binds looser than `binding` (or as loosely, on an operator's right). */
function operand(node: FormulaNode, binding: number, onRight = false): string {
  const own = bindingOf(node);
  const printed = printNode(node);
  return own < binding || (onRight && own === binding) ? `(${printed})` : printed;
}

const argumentList = (args: readonly FormulaNode[]): string => `(${args.map(printNode).join(",")})`;

type BinaryNode = Extract<FormulaNode, { kind: "binary" }>;

/** The operators and right operands down the left side of a chain that binds alike (`1+2-3`), innermost first, and
 *  the leftmost operand: walked in a loop, so a long chain cannot overflow the stack. */
function leftChain(node: BinaryNode): { leftmost: FormulaNode; links: BinaryNode[] } {
  const links: BinaryNode[] = [node];
  const binding = BINDING[node.operator];
  for (let left = node.left; left.kind === "binary" && left.operator !== "," && BINDING[left.operator] === binding; left = left.left) links.push(left);
  return { leftmost: links[links.length - 1]?.left ?? node.left, links: links.toReversed() };
}

function printBinary(node: BinaryNode): string {
  if (node.operator === ",") return `(${printNode(node.left)},${printNode(node.right)})`;
  const binding = BINDING[node.operator];
  const { leftmost, links } = leftChain(node);
  const tail = links.map((link) => `${link.operator}${operand(link.right, binding, true)}`);
  return `${operand(leftmost, binding)}${tail.join("")}`;
}

/** A run of prefixes or percents, printed in a loop so a long run cannot overflow the stack. */
function printPrefixed(node: FormulaNode): string {
  const operators: string[] = [];
  let inner = node;
  while (inner.kind === "prefix") {
    operators.push(inner.operator);
    inner = inner.operand;
  }
  return `${operators.join("")}${operand(inner, PREFIX)}`;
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

function printSpill(node: FormulaNode): string {
  return isAnchorCell(node) ? `_xlfn.ANCHORARRAY(${printNode(node)})` : `${operand(node, SPILL)}#`;
}

const dollar = (absolute: boolean): string => (absolute ? "$" : "");

function printReference(node: Extract<FormulaNode, { kind: "cell" | "column" | "row" | "name" }>): string {
  if (node.kind === "cell") return `${sheetPrefix(node.sheet)}${dollar(node.columnAbsolute)}${node.column}${dollar(node.rowAbsolute)}${node.row}`;
  if (node.kind === "column") return `${sheetPrefix(node.sheet)}${dollar(node.absolute)}${node.column}`;
  if (node.kind === "row") return `${sheetPrefix(node.sheet)}${dollar(node.absolute)}${node.row}`;
  return `${sheetPrefix(node.sheet)}${node.name}`;
}

function printNode(node: FormulaNode): string {
  switch (node.kind) {
    case "number":
      return node.text;
    case "text":
      return `"${node.value.replaceAll('"', '""')}"`;
    case "boolean":
      return node.value ? "TRUE" : "FALSE";
    case "error":
      return node.code;
    case "missing":
      return "";
    case "call":
      return `${storedCallName(node.name)}${argumentList(node.args)}`;
    default:
      return printCompound(node);
  }
}

function printCompound(node: FormulaNode): string {
  if (node.kind === "binary") return printBinary(node);
  if (node.kind === "prefix") return printPrefixed(node);
  if (node.kind === "percent") return printPercent(node);
  if (node.kind === "spill") return printSpill(node.operand);
  if (node.kind === "invoke") return printInvoke(node.callee, node.args);
  if (node.kind === "array") return `{${node.rows.map((row) => row.map(printNode).join(",")).join(";")}}`;
  return node.kind === "cell" || node.kind === "column" || node.kind === "row" || node.kind === "name" ? printReference(node) : "";
}

/** `root` as an Excel file's `<f>` holds it, without the `=`. */
export const printExcelFormula = (root: FormulaNode): string => printNode(root);
