// Generated formula ASTs for the print-then-parse property: every node kind the parser makes, placed
// only where its printed text reads back as the same node (a whole column only as a range's end, a
// space's operands only references, a missing argument never alone).

import type { BinaryNode, BinaryOperator, FormulaNode, SheetPrefix, ValueOperator } from "../../src/vue/excelFormulaAst.ts";
import { pick, type Random } from "../core/seededRandom.ts";

const LEAF_SHARE = 0.35;
const MAX_ARGUMENTS = 3;
const MAX_ROWS = 1_048_576;
const COLUMNS = ["A", "Z", "AA", "XFD", "LOG", "R", "C"];
const SHEETS: readonly (SheetPrefix | null)[] = [
  null,
  null,
  { first: "Data" },
  { first: "My data" },
  { first: "基準" },
  { first: "It's" },
  { first: "A1" },
  { first: "R1C1" },
  { first: "TRUE" },
  { first: "2024" },
  { first: "Jan", last: "Mar" },
  { first: "Q 1", last: "Q 2" },
];
const NAMES = ["rate_x", "税率", "my.name", "Name1x"];
const FUNCTIONS = ["SUM", "XLOOKUP", "FILTER", "STDEV.S", "DBCS", "LOG10", "IF", "MYFUNC", "LET"];
const NUMBERS = ["0", "12", "1.5", "2.5E+3", ".5", "1E-7"];
const TEXTS = ["", "a", 'say "hi"', "#N/A", "1,2;3", "日本"];
const ERRORS = ["#DIV/0!", "#VALUE!", "#NULL!", "#NAME?", "#NUM!", "#REF!", "#N/A"];
const VALUE_OPERATORS: readonly ValueOperator[] = ["^", "*", "/", "+", "-", "&", "=", "<>", "<", ">", "<=", ">="];

const sheeted = <T extends object>(random: Random, node: T): T => {
  const sheet = pick(random, SHEETS);
  return sheet === null ? node : { ...node, sheet };
};
const row = (random: Random): number => 1 + Math.floor(random() * MAX_ROWS);
const flag = (random: Random): boolean => random() < 0.5;

const cell = (random: Random): FormulaNode =>
  sheeted(random, { kind: "cell", column: pick(random, COLUMNS), row: row(random), columnAbsolute: flag(random), rowAbsolute: flag(random) });
const column = (random: Random): FormulaNode => sheeted(random, { kind: "column", column: pick(random, COLUMNS), absolute: flag(random) });
const wholeRow = (random: Random): FormulaNode => sheeted(random, { kind: "row", row: row(random), absolute: flag(random) });
const name = (random: Random): FormulaNode => sheeted(random, { kind: "name", name: pick(random, NAMES) });

const constant = (random: Random): FormulaNode =>
  pick(random, [
    (): FormulaNode => ({ kind: "number", text: pick(random, NUMBERS) }),
    (): FormulaNode => ({ kind: "text", value: pick(random, TEXTS) }),
    (): FormulaNode => ({ kind: "boolean", value: flag(random) }),
    (): FormulaNode => ({ kind: "error", code: pick(random, ERRORS) }),
  ])();

const arrayElement = (random: Random): FormulaNode => (random() < 0.3 ? { kind: "number", text: `-${pick(random, NUMBERS)}` } : constant(random));
const array = (random: Random): FormulaNode => {
  const width = 1 + Math.floor(random() * MAX_ARGUMENTS);
  const rows = Array.from({ length: 1 + Math.floor(random() * MAX_ARGUMENTS) }, () => Array.from({ length: width }, () => arrayElement(random)));
  return { kind: "array", rows };
};

const leaf = (random: Random): FormulaNode => pick(random, [cell, name, constant, constant, array])(random);

type Grow = (random: Random, depth: number) => FormulaNode;

const argumentsOf = (random: Random, depth: number): FormulaNode[] => {
  const count = Math.floor(random() * (MAX_ARGUMENTS + 1));
  return Array.from({ length: count }, () => (count > 1 && random() < 0.2 ? { kind: "missing" } : expression(random, depth - 1)));
};

const call: Grow = (random, depth) => ({ kind: "call", name: pick(random, FUNCTIONS), args: argumentsOf(random, depth) });

/** What a space or a union may join: something that answers a reference. */
const reference: Grow = (random, depth) =>
  depth <= 0 || random() < LEAF_SHARE ? pick(random, [cell, name])(random) : pick(random, [call, range, spill, intersection, union])(random, depth - 1);

const binary = (operator: BinaryOperator, left: FormulaNode, right: FormulaNode): FormulaNode => ({ kind: "binary", operator, left, right });

const PLAIN_CELL: FormulaNode = { kind: "cell", column: "B", row: 2, columnAbsolute: false, rowAbsolute: false };
const OPENS_SPAN = new Set<FormulaNode["kind"]>(["column", "name", "boolean"]);
const rightmostEnd = (node: FormulaNode): FormulaNode => (node.kind === "binary" && node.operator === ":" ? node.right : node);
// A spill or a call on a reference is printed starting with its reference, sheet prefix and all.
const STARTS_WITH_ITS_REFERENCE = new Set<FormulaNode["kind"]>(["spill", "invoke"]);
const withoutSheet = (node: FormulaNode): FormulaNode => {
  if (STARTS_WITH_ITS_REFERENCE.has(node.kind)) return PLAIN_CELL;
  if (node.kind !== "cell" && node.kind !== "column" && node.kind !== "row" && node.kind !== "name") return node;
  const unsheeted = { ...node };
  delete unsheeted.sheet;
  return unsheeted;
};

const isEnd = (node: FormulaNode): node is Extract<FormulaNode, { kind: "cell" | "column" | "row" }> =>
  node.kind === "cell" || node.kind === "column" || node.kind === "row";
const isRange = (node: FormulaNode): node is Extract<FormulaNode, { kind: "binary" }> => node.kind === "binary" && node.operator === ":";
const leftSheet = (node: FormulaNode): SheetPrefix | undefined => (isEnd(node) ? node.sheet : isRange(node) ? leftSheet(node.left) : undefined);
const startsUnsheeted = (node: FormulaNode): boolean => (isEnd(node) ? node.sheet === undefined : isRange(node) && startsUnsheeted(node.left));
const isLine = (node: FormulaNode): boolean => node.kind === "column" || node.kind === "row";

/** Whether a range from a left end naming a sheet to a right one naming none is printed with a bracket between them,
 *  which leaves the right end on the formula's own sheet: always for a right end that is itself a range, by chance
 *  otherwise, but never between a lone column or row and another, which in brackets would read as a name. */
function setsApart(random: Random, left: FormulaNode, right: FormulaNode): boolean {
  if (leftSheet(left) === undefined || !startsUnsheeted(right)) return false;
  return isRange(right) || (!(isLine(left) && isLine(right)) && random() < 0.5);
}

/** A range's right end that reads back as itself: a bare number would read as a row, and after a bare word
 *  (`B`, a name, TRUE) a sheet prefix would read as a 3-D span (`B:Data!C`), which no spelling avoids. */
function rangeOf(random: Random, left: FormulaNode, right: FormulaNode): FormulaNode {
  const before = rightmostEnd(left);
  const opensSpan = OPENS_SPAN.has(before.kind) && !("sheet" in before && before.sheet !== undefined);
  const number = right.kind === "number" ? PLAIN_CELL : right;
  const end = opensSpan ? withoutSheet(number) : number;
  const range: BinaryNode = { kind: "binary", operator: ":", left, right: end };
  return setsApart(random, left, end) ? { ...range, apart: true } : range;
}

/** A range: columns with columns, rows with rows, or any other operands. */
const range: Grow = (random, depth) =>
  pick(random, [
    () => rangeOf(random, column(random), column(random)),
    () => rangeOf(random, wholeRow(random), wholeRow(random)),
    () => rangeOf(random, cell(random), cell(random)),
    () => rangeOf(random, reference(random, depth - 1), expression(random, depth - 1)),
  ])();

const intersection: Grow = (random, depth) => binary(" ", reference(random, depth - 1), reference(random, depth - 1));
const union: Grow = (random, depth) => binary(",", expression(random, depth - 1), expression(random, depth - 1));
const spill: Grow = (random, depth) => ({
  kind: "spill",
  operand: random() < 0.7 ? cell(random) : pick(random, [name, (r: Random) => call(r, depth - 1)])(random),
});

const compound: readonly Grow[] = [
  call,
  range,
  intersection,
  union,
  spill,
  (random, depth) => binary(pick(random, VALUE_OPERATORS), expression(random, depth - 1), expression(random, depth - 1)),
  (random, depth) => ({ kind: "prefix", operator: pick(random, ["+", "-", "@"]), operand: expression(random, depth - 1) }),
  (random, depth) => ({ kind: "percent", operand: expression(random, depth - 1) }),
  (random, depth) => ({ kind: "invoke", callee: pick(random, [call, reference])(random, depth - 1), args: argumentsOf(random, depth) }),
];

/** One generated formula tree, nested at most `depth` deep. */
export function expression(random: Random, depth = 4): FormulaNode {
  return depth <= 0 || random() < LEAF_SHARE ? leaf(random) : pick(random, compound)(random, depth);
}
