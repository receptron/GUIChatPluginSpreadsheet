// Where Excel 365 shows an `@` in a legacy formula (saved without the dynamic-array flag): before each node that
// may give several values where the formula takes one. That is the formula's own value, an operator's operand,
// and an argument its parameter reads as a value; everything under an argument read as an array is evaluated as
// an array. Ported from formulon's `legacy_intersections` (src/io/xlsb/ptg_formula_flags.cpp, Apache-2.0; see
// THIRD_PARTY_NOTICES), less the cases this port leaves out (`outOfScope`), for which the formula is kept as
// written. Pure.

import { formulaTokens, type FormulaToken } from "agentcalc/internal/formulaTokens";
import { parseExcelFormula } from "../vue/excelFormulaParser";
import { nodesOf, type CallNode, type FormulaNode } from "../vue/excelFormulaAst";
import { arrayOperandShape, isBuiltin, legacyLetter, returnsArray, shapeOf } from "./legacyShapes";
import { referenceLength } from "./xlsxFormulaImport";

/** The parameter a node stands in (its class letter, "" outside every built-in), and whether as an operator's operand. */
interface Slot {
  letter: string;
  operand: boolean;
}

/** Whether an array-class argument holds the node (`forced`), and whether an array is accepted where it stands. */
interface Context {
  forced: boolean;
  arrayOk: boolean;
}

type SlotClass = "value" | "array" | "reference";

const NO_SLOT: Slot = { letter: "", operand: false };
const ARRAY_LETTERS = new Set(["F", "X"]);
// Calls whose LAMBDA arguments or bound names this port does not follow.
const BINDING_CALLS = new Set(["LET", "LAMBDA"]);
// Built-ins that build references from their value arguments, and those picking one by an array constant.
const BUILDING_CALLS = new Set(["OFFSET", "INDIRECT"]);
const PICKING_CALLS = new Set(["INDEX", "XLOOKUP"]);

/** The class a reference takes at `slot` in a legacy formula: an area (`area`) or one cell. */
function slotClass(slot: Slot, area: boolean): SlotClass {
  if (slot.operand) return ARRAY_LETTERS.has(slot.letter) ? "array" : "value";
  if (slot.letter === "V") return "value";
  if (slot.letter === "F") return "array";
  if (slot.letter === "I") return area ? "array" : "value";
  if (slot.letter === "Y") return area ? "value" : "reference";
  return "reference";
}

const isConstant = (node: FormulaNode): boolean => node.kind === "number" || node.kind === "text" || node.kind === "boolean" || node.kind === "error";

/** Whether `node` is an array constant, or an operator whose array operands all are (`{">","="}&0`). */
function isConstantArray(node: FormulaNode): boolean {
  if (node.kind === "array") return true;
  if (node.kind === "prefix" && node.operator !== "@") return isConstantArray(node.operand);
  if (node.kind === "percent") return isConstantArray(node.operand);
  if (node.kind !== "binary" || node.operator === ":" || node.operator === " " || node.operator === ",") return false;
  const operands = [node.left, node.right];
  return operands.some(isConstantArray) && operands.every((operand) => isConstantArray(operand) || isConstant(operand));
}

/** Whether a multi-valued `node` at `slot` takes one value, before the context says whether it is evaluated as an array. */
function takesOneValue(node: FormulaNode, slot: Slot, root: boolean, context: Context): boolean {
  if (root) return true;
  const shape = shapeOf(node);
  const letter = slot.letter;
  if (isConstantArray(node) && (letter === "I" || letter === "S" || (letter === "V" && context.arrayOk))) return false;
  const value = slotClass(slot, shape === "reference") === "value";
  if (slot.operand || shape !== "array" || node.kind !== "call") return value;
  // ROW and COLUMN give one value to an `S` parameter, and a built-in returning an array to a reference one outside an array context.
  return value || (letter === "S" && (node.name === "ROW" || node.name === "COLUMN")) || (letter === "R" && !context.arrayOk && returnsArray(node.name));
}

/** The walk's findings: the nodes that take an `@`. */
type Found = FormulaNode[];

/** Each argument of `call`, walked at its parameter: an array-class one (or the call standing as an array-class
 *  operand) evaluates everything under it as an array, and an `S` one accepts an array. */
function walkCall(call: CallNode, slot: Slot, context: Context, found: Found): void {
  const builtin = isBuiltin(call.name);
  const arrayOperand = slot.operand && ARRAY_LETTERS.has(slot.letter);
  call.args.forEach((arg, index) => {
    const param: Slot = builtin ? { letter: legacyLetter(call.name, index), operand: false } : NO_SLOT;
    const forced = context.forced || arrayOperand || ARRAY_LETTERS.has(param.letter);
    walk(arg, param, false, { forced, arrayOk: context.arrayOk || forced || param.letter === "S" }, found);
  });
}

/** The nodes under `node`, walked where they stand: an operator's operands at its slot, a reference operator's as references. */
function walkChildren(node: FormulaNode, slot: Slot, context: Context, found: Found): void {
  if (node.kind === "call") return walkCall(node, slot, context, found);
  if (node.kind === "prefix" || node.kind === "percent") return walk(node.operand, { letter: slot.letter, operand: true }, false, context, found);
  if (node.kind !== "binary") return;
  const referenceOperator = node.operator === ":" || node.operator === " " || node.operator === ",";
  const operandSlot: Slot = referenceOperator ? { letter: "R", operand: false } : { letter: slot.letter, operand: true };
  [node.left, node.right].forEach((operand) => walk(operand, operandSlot, false, context, found));
}

/** Walks `node` at `slot` (`root` for the formula's own node), adding to `found` each node that takes an `@`. A
 *  written `@` already takes one; its operand takes none. */
function walk(node: FormulaNode, slot: Slot, root: boolean, context: Context, found: Found): void {
  if (node.kind === "prefix" && node.operator === "@") return walkChildren(node.operand, slot, context, found);
  if (!context.forced && shapeOf(node) !== "scalar" && takesOneValue(node, slot, root, context)) found.push(node);
  walkChildren(node, slot, context, found);
}

/** Whether a call reaches what this port leaves out: OFFSET or INDIRECT given a multi-valued value argument (an
 *  array of references), or INDEX or XLOOKUP given an array constant where it takes one value. */
function outOfScopeCall({ name, args }: CallNode): boolean {
  if (BINDING_CALLS.has(name)) return true;
  const valueArgs = args.filter((_, index) => legacyLetter(name, index) === "V");
  if (BUILDING_CALLS.has(name)) return valueArgs.some((arg) => arrayOperandShape(arg) !== "scalar");
  return PICKING_CALLS.has(name) && valueArgs.some((arg) => arg.kind === "array");
}

/** Whether the formula holds something this port leaves out: a name (defined, LET or LAMBDA), or a call above. */
const outOfScope = (root: FormulaNode): boolean =>
  nodesOf(root).some((node) => node.kind === "name" || node.kind === "invoke" || (node.kind === "call" && outOfScopeCall(node)));

const PLAIN_ENDS = new Set<FormulaNode["kind"]>(["cell", "column", "row"]);
// The tokens of a plain range (`A1`, `:`, `A3`), and of one after a sheet and its `!`.
const RANGE_TOKENS = 3;
const SHEETED_RANGE_TOKENS = 5;

/** Whether this engine reads an `@` written at token `start` as standing before all of `node`: a call, an array
 *  constant, a spill, or a range of cells, columns or rows written without spaces. */
function readsWhole(node: FormulaNode, tokens: readonly FormulaToken[], start: number): boolean {
  if (node.kind === "call" || node.kind === "array" || node.kind === "spill") return true;
  if (node.kind !== "binary" || node.operator !== ":" || node.left.kind !== node.right.kind || !PLAIN_ENDS.has(node.left.kind)) return false;
  const sheeted = "sheet" in node.left && node.left.sheet !== undefined;
  return referenceLength(tokens, start, true) === (sheeted ? SHEETED_RANGE_TOKENS : RANGE_TOKENS);
}

/** The character offset of token `index`. */
const offsetOf = (tokens: readonly FormulaToken[], index: number): number => tokens.slice(0, index).reduce((sum, token) => sum + token.text.length, 0);

/** `body` with an `@` at each of `offsets`. */
function withAts(body: string, offsets: readonly number[]): string {
  const sorted = [0, ...offsets.toSorted((a, b) => a - b), body.length];
  return sorted
    .slice(1)
    .map((end, index) => body.slice(sorted[index], end))
    .join("@");
}

/**
 * `formula` (with its `=`), a legacy formula in this engine's spelling, with an `@` wherever Excel 365 shows one
 * for it; as it is when it needs none, does not parse, or holds what this port leaves out.
 */
export function withLegacyIntersections(formula: string): string {
  const sign = formula.startsWith("=") ? "=" : "";
  const body = formula.slice(sign.length);
  const starts = new Map<FormulaNode, number>();
  const root = parseExcelFormula(body, "typed", starts);
  if (root === null || outOfScope(root)) return formula;
  const found: Found = [];
  walk(root, NO_SLOT, true, { forced: false, arrayOk: false }, found);
  const tokens = formulaTokens(body);
  const offsets = found.flatMap((node) => {
    const start = starts.get(node);
    return start !== undefined && readsWhole(node, tokens, start) ? [offsetOf(tokens, start)] : [];
  });
  return offsets.length === found.length ? `${sign}${withAts(body, offsets)}` : formula;
}
