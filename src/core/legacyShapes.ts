// What a node of a legacy formula (one Excel saved without the dynamic-array flag) gives, as Excel judges it
// statically: one value, a reference that may cover several cells, or an array. Operators never lift here: in a
// legacy formula an operator over a range takes one value of it. Ported from formulon's `Shapes` with lifting off
// (src/io/xlsb/ptg_operand_class.cpp, Apache-2.0; see THIRD_PARTY_NOTICES). Pure.

import { parameterLetter } from "agentcalc/internal/parameterClasses";
import { columnToIndex } from "agentcalc/internal/parser";
import { EXCEL_COLUMNS, EXCEL_ROWS } from "agentcalc/internal/excelGrid";
import { EXCEL_FUNCTION_NAMES } from "../vue/excelFunctionNames";
import { childrenOf, type CallNode, type FormulaNode } from "../vue/excelFormulaAst";

export type Shape = "scalar" | "reference" | "array";

// The built-ins Excel 365 marks dynamic-array when every argument is one cell (formulon's kArrayResults).
const ARRAY_RESULTS: ReadonlySet<string> = new Set(
  `BYCOL BYROW CELL CHOOSECOLS CHOOSEROWS COPILOT DROP ENCODEURL EXPAND FILTER FILTERXML FREQUENCY GROUPBY GROWTH HSTACK
  IFS LINEST LOGEST MAKEARRAY MAP MINVERSE MMULT MODE.MULT MUNIT PIVOTBY RANDARRAY REDUCE REGEXEXTRACT SCAN SEQUENCE SORT
  SORTBY STOCKHISTORY SWITCH TAKE TEXTSPLIT TOCOL TOROW TRANSPOSE TREND TRIMRANGE UNIQUE VSTACK WEBSERVICE WRAPCOLS
  WRAPROWS`.split(/\s+/u),
);
// The built-ins answering one of their `S` (or, here, `I`) arguments, or an error in its place.
const PASSING = new Set(["IF", "CHOOSE", "IFERROR", "IFNA"]);
// Built-ins whose every argument a legacy formula reads as a value (formulon's kLegacyParameterClasses).
const LEGACY_VALUE_PARAMETERS = new Set(["IFERROR", "TRANSPOSE"]);
const REFERENCE_OPERATORS = new Set([":", " ", ","]);
// The largest integer Excel stores as a PtgInt, the constant a picking argument must be.
const MAX_PTG_INT = 65_535;
// INDEX's area number, which may be an array constant and still pick one area, and how many arguments make OFFSET's
// size its own (base, rows, columns).
const AREA_ARGUMENT = 3;
const OFFSET_ARGUMENTS = 3;

export const isBuiltin = (name: string): boolean => EXCEL_FUNCTION_NAMES.has(name);

export const returnsArray = (name: string): boolean => ARRAY_RESULTS.has(name);

/** The class letter argument `index` of the built-in `name` takes in a legacy formula. */
export const legacyLetter = (name: string, index: number): string => (LEGACY_VALUE_PARAMETERS.has(name) ? "V" : parameterLetter(name, index));

/** Whether `node` is a positive integer constant Excel stores as such, and `want` when one is given. */
function isPositiveInteger(node: FormulaNode | undefined, want?: number): boolean {
  if (node?.kind !== "number") return false;
  const value = Number(node.text);
  return Number.isInteger(value) && value >= 1 && value <= MAX_PTG_INT && (want === undefined || value === want);
}

const span = (first: number, last: number): number => Math.abs(first - last) + 1;

/** The rows and columns of a plain reference: a cell, or a range of cells, whole columns or whole rows. */
function extent(node: FormulaNode | undefined): [number, number] | null {
  if (node?.kind === "cell") return [1, 1];
  if (node?.kind !== "binary" || node.operator !== ":") return null;
  const { left, right } = node;
  if (left.kind === "cell" && right.kind === "cell") return [span(left.row, right.row), span(columnToIndex(left.column), columnToIndex(right.column))];
  if (left.kind === "column" && right.kind === "column") return [EXCEL_ROWS, span(columnToIndex(left.column), columnToIndex(right.column))];
  if (left.kind === "row" && right.kind === "row") return [span(left.row, right.row), EXCEL_COLUMNS];
  return null;
}

/** What a built-in answering one of its arguments passes on: the first multi-valued `S` or `I` argument's shape. */
function passedShape({ name, args }: CallNode): Shape {
  return args.reduce<Shape>((passed, arg, index) => {
    const letter = legacyLetter(name, index);
    const shape = shapeOf(arg);
    return (letter === "S" || letter === "I") && shape !== "scalar" && passed !== "array" ? shape : passed;
  }, "scalar");
}

/** INDEX: one cell of a reference picked by positive constants (a row alone will do), one element of an array only
 *  by a row and a column; a union is several areas until an area number picks one. */
function indexShape(args: readonly FormulaNode[]): Shape {
  const [first] = args;
  const source = first === undefined || (first.kind === "binary" && first.operator === ",") ? "reference" : arrayOperandShape(first);
  if (source === "scalar") return source;
  const picked = args.slice(1).every((arg, offset) => (offset + 1 === AREA_ARGUMENT && arg.kind === "array") || isPositiveInteger(arg));
  if (!picked) return source;
  return args.length >= AREA_ARGUMENT || (args.length === 2 && source === "reference") ? "scalar" : source;
}

/** OFFSET: one cell from a one-cell base whose height and width are 1 or absent, unless an array argument spreads it. */
function offsetShape(args: readonly FormulaNode[]): Shape {
  const [base, , , height, width] = args;
  if (args.slice(1).some((arg) => shapeOf(arg) === "array")) return "reference";
  if (args.length < OFFSET_ARGUMENTS || base === undefined || shapeOf(base) !== "scalar") return "reference";
  return (height === undefined || isPositiveInteger(height, 1)) && (width === undefined || isPositiveInteger(width, 1)) ? "scalar" : "reference";
}

/** XLOOKUP: one cell when the return array runs along the lookup array, a column for a column or a row for a row. */
function xlookupShape(args: readonly FormulaNode[], passed: Shape): Shape {
  const [lookup, result] = [extent(args[1]), extent(args[2])];
  if (passed !== "scalar" || lookup === null || result === null) return "reference";
  if (lookup[1] === 1) return result[1] === 1 ? "scalar" : "reference";
  if (lookup[0] === 1) return result[0] === 1 ? "scalar" : "reference";
  return "reference";
}

/** What a call returns; a function Excel does not know is taken to return an array. */
function callShape(node: CallNode): Shape {
  const { name, args } = node;
  if (!isBuiltin(name)) return "array";
  const passed = passedShape(node);
  if (PASSING.has(name)) return passed;
  if (name === "INDEX") return indexShape(args);
  if (name === "OFFSET") return offsetShape(args);
  if (name === "INDIRECT") return "reference";
  if (name === "ROW" || name === "COLUMN") return args[0] !== undefined && shapeOf(args[0]) !== "scalar" ? "array" : "scalar";
  if (name === "XLOOKUP") return xlookupShape(args, passed);
  return returnsArray(name) ? "array" : "scalar";
}

/** An operator over references: a range is one, an intersection is one when both sides may cover several cells. */
function binaryShape(node: Extract<FormulaNode, { kind: "binary" }>): Shape {
  if (node.operator === ":") return "reference";
  if (node.operator !== " ") return "scalar";
  return shapeOf(node.left) !== "scalar" && shapeOf(node.right) !== "scalar" ? "reference" : "scalar";
}

/** What `node` gives in a legacy formula. A defined name or LET name, which this port leaves out, counts as a reference. */
export function shapeOf(node: FormulaNode): Shape {
  if (node.kind === "cell") return node.sheet?.last === undefined ? "scalar" : "reference";
  if (node.kind === "column" || node.kind === "row" || node.kind === "spill" || node.kind === "name") return "reference";
  if (node.kind === "array" || node.kind === "invoke") return "array";
  if (node.kind === "call") return callShape(node);
  return node.kind === "binary" ? binaryShape(node) : "scalar";
}

const isValueOperator = (node: FormulaNode): boolean =>
  node.kind === "percent" || (node.kind === "prefix" && node.operator !== "@") || (node.kind === "binary" && !REFERENCE_OPERATORS.has(node.operator));

/** `shapeOf` where operators evaluate as arrays, as under an array-class parameter (`INDEX(A1:A5*2,2)`). */
export function arrayOperandShape(node: FormulaNode): Shape {
  if (!isValueOperator(node)) return shapeOf(node);
  return childrenOf(node).some((child) => arrayOperandShape(child) !== "scalar") ? "array" : "scalar";
}
