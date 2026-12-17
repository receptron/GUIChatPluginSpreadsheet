/**
 * A recursive-descent parser for Excel's formula grammar, from loosest to tightest: comparisons, `&`,
 * `+ -`, `* /`, `^`, `%`, prefix signs and `@`, the space of an intersection, `:`, the spill `#`, then
 * atoms. Every binary operator is left-associative, `^` included, as in Excel. Pure.
 */

import { isOther } from "agentcalc/internal/formulaTokens";
import { literalAsRead } from "agentcalc/internal/literalDigits";
import { isAnchorCell, type BinaryNode, type FormulaNode, type PrefixOperator, type ValueOperator } from "./excelFormulaAst";
import {
  atLayout,
  cursorOver,
  expect,
  FormulaSyntaxError,
  nextIndex,
  nextIs,
  peek,
  skipLayout,
  startingAt,
  take,
  takeIf,
  touching,
  type FormulaCursor,
  type FormulaSpelling,
} from "./excelFormulaCursor";
import { asRangeEnd, readSheetPrefix, sheetedReference, wordNode } from "./excelFormulaReferences";
import { STORED_FUNCTION_NAMES } from "./excelFunctionNames";
import { isSetApart } from "./rangeSheets";

// A literal past Excel's significant digits is written as the value Excel and the engine read from it.
const numberText = (written: string): string => literalAsRead(written).toUpperCase();

const BINARY_LEVELS: readonly (readonly ValueOperator[])[] = [["=", "<>", "<", ">", "<=", ">="], ["&"], ["+", "-"], ["*", "/"], ["^"]];
const PREFIX_OPERATORS: readonly PrefixOperator[] = ["+", "-", "@"];
// The prefixes a file stores a newer function's name under, longest first.
const STORAGE_PREFIXES = /^_XLFN\.(?:_XLWS\.)?/;
const CLOSED_TEXT = /^"((?:[^"]|"")*)"$/;
// A node a space after it can intersect: a reference, or a call or union that may answer one.
const REFERENCE_SHAPED = new Set<FormulaNode["kind"]>(["cell", "name", "call", "invoke", "spill"]);
const REFERENCE_OPERATORS = new Set([":", " ", ","]);

interface Operand {
  node: FormulaNode;
  // Written as one word or number, not in brackets: only such an operand can be a column or row of a range.
  bare: boolean;
}

/** The operator of `operators` at the cursor (two characters before one: `<=` before `<`), stepped past; null when none. */
function operatorAt(cursor: FormulaCursor, operators: readonly ValueOperator[]): ValueOperator | null {
  if (peek(cursor)?.kind !== "other") return null;
  skipLayout(cursor);
  const token = touching(cursor);
  if (token === undefined) return null;
  const following = cursor.tokens[cursor.at + 1];
  const pair = following?.kind === "other" ? token.text + following.text : "";
  const operator = operators.find((candidate) => candidate === pair) ?? operators.find((candidate) => candidate === token.text);
  if (operator !== undefined) cursor.at += operator.length;
  return operator ?? null;
}

function parseLevel(cursor: FormulaCursor, level: number): FormulaNode {
  const operators = BINARY_LEVELS[level];
  if (operators === undefined) return parsePercent(cursor);
  const begin = nextIndex(cursor);
  let node = parseLevel(cursor, level + 1);
  for (let operator = operatorAt(cursor, operators); operator !== null; operator = operatorAt(cursor, operators)) {
    node = startingAt(cursor, { kind: "binary", operator, left: node, right: parseLevel(cursor, level + 1) }, begin);
  }
  return node;
}

const parseExpression = (cursor: FormulaCursor): FormulaNode => parseLevel(cursor, 0);

function parsePercent(cursor: FormulaCursor): FormulaNode {
  const begin = nextIndex(cursor);
  let node = parsePrefixed(cursor);
  while (takeIf(cursor, "%")) node = startingAt(cursor, { kind: "percent", operand: node }, begin);
  return node;
}

interface PlacedPrefix {
  operator: PrefixOperator;
  at: number;
}

/** The sign or `@` at the cursor with its token index, stepped past; undefined when none stands there. */
function takePrefix(cursor: FormulaCursor): PlacedPrefix | undefined {
  const at = nextIndex(cursor);
  const operator = PREFIX_OPERATORS.find((candidate) => takeIf(cursor, candidate));
  return operator === undefined ? undefined : { operator, at };
}

/** A run of signs and `@` before an operand, read in a loop so a long run cannot overflow the stack. */
function parsePrefixed(cursor: FormulaCursor): FormulaNode {
  const operators: PlacedPrefix[] = [];
  for (let prefix = takePrefix(cursor); prefix !== undefined; prefix = takePrefix(cursor)) operators.push(prefix);
  return operators.reduceRight<FormulaNode>(
    (operand, { operator, at }) => startingAt(cursor, { kind: "prefix", operator, operand }, at),
    parseIntersection(cursor),
  );
}

const isReferenceShaped = (node: FormulaNode): boolean => REFERENCE_SHAPED.has(node.kind) || (node.kind === "binary" && REFERENCE_OPERATORS.has(node.operator));

/** Whether a space stands after `left` and before what can start a reference: Excel's intersection, not layout. */
function intersectionFollows(cursor: FormulaCursor, left: FormulaNode): boolean {
  if (!atLayout(cursor) || !isReferenceShaped(left)) return false;
  const next = peek(cursor);
  return next?.kind === "word" || next?.kind === "sheet" || next?.kind === "number" || isOther(next, "(");
}

function parseIntersection(cursor: FormulaCursor): FormulaNode {
  const begin = nextIndex(cursor);
  let node = parseRange(cursor);
  while (intersectionFollows(cursor, node)) node = startingAt(cursor, { kind: "binary", operator: " ", left: node, right: parseRange(cursor) }, begin);
  return node;
}

/** A range's end read at the cursor: a bare name or number as a whole column or row. */
function rangeEnd(cursor: FormulaCursor, { node, bare }: Operand, begin: number): FormulaNode {
  return bare ? startingAt(cursor, asRangeEnd(node), begin) : node;
}

/** A range from `left` to `right`, set apart (rangeSheets.ts) when a bracket stood around either. */
function rangeNode(left: FormulaNode, right: FormulaNode, bracketed: boolean): BinaryNode {
  const range: BinaryNode = { kind: "binary", operator: ":", left, right };
  return isSetApart(left, right, bracketed) ? { ...range, apart: true } : range;
}

function parseRange(cursor: FormulaCursor): FormulaNode {
  const begin = nextIndex(cursor);
  const first = parseRangeOperand(cursor);
  if (!nextIs(cursor, ":")) return first.node;
  let node = rangeEnd(cursor, first, begin);
  let leftBracketed = isOther(cursor.tokens[begin], "(");
  while (takeIf(cursor, ":")) {
    const at = nextIndex(cursor);
    const right = rangeEnd(cursor, parseRangeOperand(cursor), at);
    node = startingAt(cursor, rangeNode(node, right, leftBracketed || isOther(cursor.tokens[at], "(")), begin);
    leftBracketed = false;
  }
  return node;
}

/** An atom with what binds tighter than `:` right after it, nothing between: a spill `#`, or a call on its answer. */
function parseRangeOperand(cursor: FormulaCursor): Operand {
  const begin = nextIndex(cursor);
  const operand = parseAtom(cursor);
  if (isOther(touching(cursor), "#")) {
    cursor.at += 1;
    return { node: startingAt(cursor, { kind: "spill", operand: operand.node }, begin), bare: false };
  }
  let node = operand.node;
  while (isOther(touching(cursor), "(")) node = startingAt(cursor, { kind: "invoke", callee: node, args: parseArguments(cursor) }, begin);
  return node === operand.node ? operand : { node, bare: false };
}

function parseAtom(cursor: FormulaCursor): Operand {
  skipLayout(cursor);
  const begin = cursor.at;
  const atom = unplacedAtom(cursor);
  // A group's node is the expression inside its brackets, which records where it starts itself.
  return isOther(cursor.tokens[begin], "(") ? atom : { ...atom, node: startingAt(cursor, atom.node, begin) };
}

function unplacedAtom(cursor: FormulaCursor): Operand {
  const sheet = readSheetPrefix(cursor);
  if (sheet !== null) return { node: sheetedReference(cursor, sheet), bare: true };
  const next = take(cursor);
  if (next.kind === "number") return { node: { kind: "number", text: numberText(next.text) }, bare: true };
  if (next.kind === "word") return wordOperand(cursor, next.text);
  if (next.kind === "other") return { node: bracketed(cursor, next.text), bare: false };
  return { node: literalNode(next.kind, next.text), bare: false };
}

/** A quoted text or an error literal. */
function literalNode(kind: string, text: string): FormulaNode {
  if (kind === "error") return { kind: "error", code: text.toUpperCase() };
  const [, inner] = (kind === "text" && CLOSED_TEXT.exec(text)) || [];
  if (inner === undefined) throw new FormulaSyntaxError(`not a literal: ${text}`);
  return { kind: "text", value: inner.replaceAll('""', '"') };
}

/** A word: a call when `(` touches it, else a cell, a boolean or a name. */
function wordOperand(cursor: FormulaCursor, word: string): Operand {
  if (!isOther(touching(cursor), "(")) return { node: wordNode(word), bare: true };
  return { node: callNode(functionName(word, cursor.spelling), parseArguments(cursor)), bare: false };
}

/** A function's name in capitals, JIS as Excel stores it (DBCS), and in a file's spelling without its `_xlfn.` prefix. */
function functionName(word: string, spelling: FormulaSpelling): string {
  const upper = word.toUpperCase();
  const unprefixed = spelling === "stored" ? upper.replace(STORAGE_PREFIXES, "") : upper;
  return STORED_FUNCTION_NAMES[unprefixed] ?? unprefixed;
}

/** A call; `ANCHORARRAY` of one cell is that cell's spill (`A1#`), and `SINGLE` of one argument is its `@`, which a
 *  file spells so. */
function callNode(name: string, args: FormulaNode[]): FormulaNode {
  const [only] = args;
  if (name === "ANCHORARRAY" && args.length === 1 && only !== undefined && isAnchorCell(only)) return { kind: "spill", operand: only };
  if (name === "SINGLE" && args.length === 1 && only !== undefined) return { kind: "prefix", operator: "@", operand: only };
  return { kind: "call", name, args };
}

/** The arguments in brackets at the cursor; an argument left empty is a missing node. */
function parseArguments(cursor: FormulaCursor): FormulaNode[] {
  expect(cursor, "(");
  if (takeIf(cursor, ")")) return [];
  const args: FormulaNode[] = [];
  do {
    args.push(nextIs(cursor, ",") || nextIs(cursor, ")") ? { kind: "missing" } : parseExpression(cursor));
  } while (takeIf(cursor, ","));
  expect(cursor, ")");
  return args;
}

/** What a `(` or `{` opens: a group, a union inside it (`(A1,B1)`), or an array constant. */
function bracketed(cursor: FormulaCursor, opener: string): FormulaNode {
  if (opener === "{") return arrayConstant(cursor);
  if (opener !== "(") throw new FormulaSyntaxError(`unexpected ${opener}`);
  const begin = nextIndex(cursor);
  let node = parseExpression(cursor);
  while (takeIf(cursor, ",")) node = startingAt(cursor, { kind: "binary", operator: ",", left: node, right: parseExpression(cursor) }, begin);
  expect(cursor, ")");
  return node;
}

function arrayConstant(cursor: FormulaCursor): FormulaNode {
  const rows: FormulaNode[][] = [];
  do {
    const row: FormulaNode[] = [];
    do row.push(arrayElement(cursor));
    while (takeIf(cursor, ","));
    rows.push(row);
  } while (takeIf(cursor, ";"));
  expect(cursor, "}");
  return { kind: "array", rows };
}

/** One element of an array constant: a number a `-` may lead, a text, a boolean or an error. */
function arrayElement(cursor: FormulaCursor): FormulaNode {
  const signed = takeIf(cursor, "-");
  const token = take(cursor);
  if (token.kind === "number") return { kind: "number", text: `${signed ? "-" : ""}${numberText(token.text)}` };
  const node = !signed && token.kind === "word" ? wordNode(token.text) : literalNode(signed ? "" : token.kind, token.text);
  if (node.kind !== "boolean" && node.kind !== "text" && node.kind !== "error") throw new FormulaSyntaxError("not a constant");
  return node;
}

/**
 * The AST of `body` (a formula without its `=`), or null when Excel's grammar cannot read it. A deep
 * nesting that would overflow the stack is also null.
 */
export function parseExcelFormula(body: string, spelling: FormulaSpelling = "typed", starts?: Map<FormulaNode, number>): FormulaNode | null {
  const cursor = cursorOver(body, spelling, starts);
  try {
    const node = parseExpression(cursor);
    return peek(cursor) === undefined ? node : null;
  } catch (error) {
    if (error instanceof FormulaSyntaxError || error instanceof RangeError) return null;
    throw error;
  }
}
