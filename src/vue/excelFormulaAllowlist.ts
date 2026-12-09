/**
 * Whether Excel reads a parsed formula as this engine does, node by node. Anything not listed is
 * refused, so the export writes that cell's answer instead of its formula. Pure.
 */

import {
  childrenOf,
  isAnchorCell,
  nodesOf,
  type BinaryNode,
  type CallNode,
  type FormulaNode,
  type InvokeNode,
  type NameNode,
  type SheetPrefix,
} from "./excelFormulaAst";
import { EXCEL_FUNCTION_NAMES } from "./excelFunctionNames";

// Calls whose parameters or function arguments Excel stores under prefixes of their own
// (`_xlpm.x`, `_xleta.SUM`), which the export does not write.
const NEEDS_NAME_PREFIXES = new Set(["LET", "LAMBDA", "MAP", "REDUCE", "SCAN", "BYROW", "BYCOL", "MAKEARRAY", "ISOMITTED", "GROUPBY", "PIVOTBY"]);

// Excel's specification limits: functions nested in one another, and the characters of a text constant.
export const EXCEL_MAX_NESTED_CALLS = 64;
export const EXCEL_MAX_TEXT_CONSTANT_LENGTH = 255;

const NO_NAMES: ReadonlySet<string> = new Set();

const ALWAYS_SAFE = new Set<FormulaNode["kind"]>(["cell", "number", "boolean", "error", "missing", "percent", "prefix"]);
const REFERENCE_OPERAND = new Set<FormulaNode["kind"]>(["cell", "call", "spill"]);
const COMBINED_REFERENCE = new Set([":", " ", ","]);
const LINE_KINDS: readonly ("column" | "row")[] = ["column", "row"];

/** Whether a node answers a reference Excel can intersect or join: a cell, a range, a spill, or a call. */
const isReference = (node: FormulaNode): boolean => REFERENCE_OPERAND.has(node.kind) || (node.kind === "binary" && COMBINED_REFERENCE.has(node.operator));

/** Whether a range's end is an area's corner: a cell, a call that may answer a reference, or a range of them. */
const isAreaEnd = (node: FormulaNode): boolean =>
  node.kind === "cell" || node.kind === "call" || (node.kind === "binary" && node.operator === ":" && isAreaEnd(node.left) && isAreaEnd(node.right));

const sheetOf = (node: FormulaNode): SheetPrefix | undefined => {
  if (node.kind === "cell" || node.kind === "column" || node.kind === "row") return node.sheet;
  return node.kind === "binary" && node.operator === ":" ? sheetOf(node.left) : undefined;
};

/** Whether a range's right end names no sheet, or the one sheet its left end names (`Data!B:Data!B`). */
function sameSheet(left: FormulaNode, right: FormulaNode): boolean {
  const rightSheet = sheetOf(right);
  if (rightSheet === undefined) return true;
  const leftSheet = sheetOf(left);
  return rightSheet.last === undefined && leftSheet?.last === undefined && leftSheet?.first === rightSheet.first;
}

/** Whether a range's end is a whole column (or row), or a chain of them (`A:C:E`). */
const isLineEnd = (node: FormulaNode, kind: "column" | "row"): boolean =>
  node.kind === kind || (node.kind === "binary" && node.operator === ":" && isLineEnd(node.left, kind) && isLineEnd(node.right, kind));

/** Whether `:` joins ends of one kind: columns, rows, or corners of an area. */
function isRange({ left, right }: BinaryNode): boolean {
  const lines = LINE_KINDS.some((kind) => isLineEnd(left, kind) && isLineEnd(right, kind));
  return (lines || (isAreaEnd(left) && isAreaEnd(right))) && sameSheet(left, right);
}

function isSafeBinary(node: BinaryNode): boolean {
  if (node.operator === ":") return isRange(node);
  if (node.operator === " " || node.operator === ",") return isReference(node.left) && isReference(node.right);
  return true;
}

const isLine = (node: FormulaNode): boolean => node.kind === "column" || node.kind === "row";

/** Whether a whole column or row stands under `node` as anything but an end of its range. */
const holdsLooseLine = (node: FormulaNode): boolean => !(node.kind === "binary" && node.operator === ":") && childrenOf(node).some(isLine);

// Excel refuses an array constant whose rows differ in length (`{1;2,3}`) at entry.
const isRectangular = (rows: readonly (readonly FormulaNode[])[]): boolean => rows.every((row) => row.length === rows[0].length);

/** How `definedNames` spells a name node: `NAME`, or `SHEET!NAME` for a sheet's own name written with its sheet; null for a 3-D one. */
export function definedNameKey(name: string, sheet: SheetPrefix | undefined): string | null {
  if (sheet === undefined) return name.toUpperCase();
  return sheet.last === undefined ? `${sheet.first.toUpperCase()}!${name.toUpperCase()}` : null;
}

/** The LAMBDAs a file writes, spelled as definedNameKey spells them, each with how many parameters it takes. */
export type LambdaArities = ReadonlyMap<string, number>;

const NO_LAMBDAS: LambdaArities = new Map();

/** The defined names a formula may keep, spelled as definedNameKey spells them: every one the file writes that the
 *  formula sees, and of those the LAMBDAs, which it may only call. */
interface WrittenNameKeys {
  definedNames: ReadonlySet<string>;
  lambdaArities: LambdaArities;
}

/** Whether `node` is a defined name the file defines and the formula sees, read as a value: a LAMBDA is only called. */
function isWrittenName(node: NameNode, written: WrittenNameKeys): boolean {
  const key = definedNameKey(node.name, node.sheet);
  return key !== null && written.definedNames.has(key) && !written.lambdaArities.has(key);
}

/** Whether a call of the LAMBDA `key` passes it an argument for each parameter: Excel answers #VALUE! for another count,
 *  and reads an argument left empty as omitted (ISOMITTED), which this engine reads as blank. */
const callsLambdaFully = (key: string, args: readonly FormulaNode[], written: WrittenNameKeys): boolean =>
  written.lambdaArities.get(key) === args.length && args.every((arg) => arg.kind !== "missing");

/** Whether a call is to one of Excel's functions it reads as this engine does, or a full call of a LAMBDA the file defines. */
const isSafeCall = ({ name, args }: CallNode, written: WrittenNameKeys): boolean =>
  EXCEL_FUNCTION_NAMES.has(name) ? !NEEDS_NAME_PREFIXES.has(name) : callsLambdaFully(name, args, written);

/** Whether `node` fully calls a LAMBDA the file defines, named with the sheet it belongs to (`Calc!Half(8)`). */
function isQualifiedLambdaCall(node: InvokeNode, written: WrittenNameKeys): boolean {
  const { callee } = node;
  const key = callee.kind === "name" && callee.sheet !== undefined ? definedNameKey(callee.name, callee.sheet) : null;
  return key !== null && callsLambdaFully(key, node.args, written);
}

/** The callees of `root`'s calls of a sheet's own LAMBDA named with its sheet (`Calc!Half(8)`). */
const qualifiedLambdaCallees = (root: FormulaNode, written: WrittenNameKeys): ReadonlySet<FormulaNode> =>
  new Set(nodesOf(root).flatMap((node) => (node.kind === "invoke" && isQualifiedLambdaCall(node, written) ? [node.callee] : [])));

function isSafeKind(node: FormulaNode, written: WrittenNameKeys): boolean {
  if (node.kind === "array") return isRectangular(node.rows);
  if (node.kind === "name") return isWrittenName(node, written);
  if (ALWAYS_SAFE.has(node.kind) || isLine(node)) return true;
  if (node.kind === "text") return node.value.length <= EXCEL_MAX_TEXT_CONSTANT_LENGTH;
  if (node.kind === "call") return isSafeCall(node, written);
  if (node.kind === "spill") return isAnchorCell(node.operand);
  return node.kind === "binary" && isSafeBinary(node);
}

/** Whether `node` is safe, a LAMBDA named with its sheet among `callees` safe as the callee of its call. */
function isSafeNode(node: FormulaNode, written: WrittenNameKeys, callees: ReadonlySet<FormulaNode>): boolean {
  if (callees.has(node)) return true;
  if (node.kind === "invoke") return callees.has(node.callee);
  return isSafeKind(node, written) && !holdsLooseLine(node);
}

/** Whether every node of `root` is safe, given the names the file writes. */
function everyNodeSafe(root: FormulaNode, written: WrittenNameKeys): boolean {
  const callees = qualifiedLambdaCallees(root, written);
  return nodesOf(root).every((node) => isSafeNode(node, written, callees));
}

/** Whether `node` is written as a call: a call, or an `@`, written `_xlfn.SINGLE(…)`. */
const isCallWritten = (node: FormulaNode): boolean => node.kind === "call" || (node.kind === "prefix" && node.operator === "@");

/** How deep calls nest in `root`, counted without recursion. */
function callDepth(root: FormulaNode): number {
  const pending: [FormulaNode, number][] = [[root, 0]];
  let deepest = 0;
  for (let entry = pending.pop(); entry !== undefined; entry = pending.pop()) {
    const [node, outer] = entry;
    const depth = outer + (isCallWritten(node) ? 1 : 0);
    deepest = Math.max(deepest, depth);
    childrenOf(node).forEach((child) => pending.push([child, depth]));
  }
  return deepest;
}

/**
 * Whether every node of `root` is one Excel reads as this engine does: references on its grid, its own
 * functions, operators where it takes them (`@` among them, written as `_xlfn.SINGLE`), spills of a cell,
 * and constants within its limits. Not a name, unless `definedNames` holds it (definedNameKey) as one the file defines, or a column or row outside a range;
 * a LAMBDA of `lambdaArities` only as a call, a sheet's own named with its sheet (`Calc!Half(8)`) among them.
 */
export const isExcelSafe = (root: FormulaNode, definedNames: ReadonlySet<string> = NO_NAMES, lambdaArities: LambdaArities = NO_LAMBDAS): boolean =>
  !isLine(root) && everyNodeSafe(root, { definedNames, lambdaArities }) && callDepth(root) <= EXCEL_MAX_NESTED_CALLS;
