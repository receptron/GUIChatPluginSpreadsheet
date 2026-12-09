// Where a legacy formula (saved without the dynamic-array flag) takes the `@` Excel 365 shows for it. The named
// cases are formulon's (tests/unit/io/xlsb/ptg_codec_function_classes_test.cpp, LegacyIntersectionsFollowExcelsFormula2),
// which pins them to Excel's Formula2 text; the generated ones check what must hold of any answer.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withLegacyIntersections } from "../../src/core/legacyIntersections.js";
import { shapeOf } from "../../src/core/legacyShapes.js";
import { parseExcelFormula } from "../../src/vue/excelFormulaParser.js";
import { nodesOf, type FormulaNode } from "../../src/vue/excelFormulaAst.js";
import { formulaTokens } from "../../src/engine/formulaTokens.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const SEED = Number(process.env["LEGACY_FORMULA_SEED"] ?? Date.now() % 100000);
const GENERATED_FORMULAS = 3000;
const MAX_DEPTH = 4;
const seedNote = (formula: string): string => `${formula} (LEGACY_FORMULA_SEED=${SEED})`;

const legacy = (body: string): string => withLegacyIntersections(`=${body}`).slice(1);

describe("withLegacyIntersections: the @ Excel 365 shows in a legacy formula", () => {
  it("intersects an area or array constant where one value is taken", () => {
    const cases: Record<string, string> = {
      "{1,2}": "@{1,2}",
      "-{1,2}": "-@{1,2}",
      "{1,2}+1": "@{1,2}+1",
      "(A1:A3)": "(@A1:A3)",
      "MAX(A1:A3)+A1:A3": "MAX(A1:A3)+@A1:A3",
      "IFERROR(A1:A3,0)": "IFERROR(@A1:A3,0)",
      "SUM(A1:A3*2)": "SUM(@A1:A3*2)",
      "SUM(--ISBLANK(B1:B3))": "SUM(--ISBLANK(@B1:B3))",
    };
    Object.entries(cases).forEach(([body, expected]) => assert.equal(legacy(body), expected, body));
  });

  it("intersects a call that may return several cells, and what it intersects itself", () => {
    const cases: Record<string, string> = {
      "TRANSPOSE(A1:A3)": "@TRANSPOSE(@A1:A3)",
      "CHOOSE(1,A1:A3)": "@CHOOSE(1,A1:A3)",
      "INDEX(A1:A3,0)": "@INDEX(A1:A3,0)",
      "OFFSET(A1,0,0,2,1)": "@OFFSET(A1,0,0,2,1)",
      "INDEX((A1:A2,C1:C2),,,2)": "@INDEX((A1:A2,C1:C2),,,2)",
      "CHOOSE({1;2},1,2)": "@CHOOSE({1;2},1,2)",
      "ABS(CHOOSE({1;2},-1,2))": "ABS(@CHOOSE({1;2},-1,2))",
      "SUM(ROW(A1:A3))": "SUM(@ROW(A1:A3))",
      "ISREF(ROW(A1:A3))": "ISREF(@ROW(A1:A3))",
      "N(SEQUENCE(3))": "N(@SEQUENCE(3))",
    };
    Object.entries(cases).forEach(([body, expected]) => assert.equal(legacy(body), expected, body));
  });

  it("intersects INDEX over an array when the column is left out, since it may return a row", () => {
    ["TYPE(INDEX({1;2;3},2))", "TYPE(INDEX(SEQUENCE(3),2))", "TYPE(INDEX(SEQUENCE(1,3),2))", "TYPE(INDEX(UNIQUE(A1:A3),2))"].forEach((body) =>
      assert.equal(legacy(body), `TYPE(@${body.slice("TYPE(".length)}`, body),
    );
  });

  it("intersects nothing where every value is one or the parameter takes the area or an array", () => {
    [
      "SUM(A1:A3)",
      "SUMPRODUCT(A1:A3*1)",
      "N(A1:A3)",
      "ISREF(A1:A3)",
      "SUM((A1,A2))",
      "(A1,A2)",
      "INDEX(A1:A3,1)",
      "OFFSET(A1,0,0)",
      "XLOOKUP(2,A1:A3,A1:A3)",
      "IFERROR(A1,0)",
      "SUM({1,2})",
      "AGGREGATE(15,6,ROW(C4:C19)/((B4:B19=J5)*ISNUMBER(MATCH(C4:C19,H4:H12,0))),2)",
      "MATCH(TRUE,INDEX(ISBLANK(B1:B3),0),0)",
      "ROWS(FILTER(A1:A3,ISNUMBER(A1:A3)))",
      "XMATCH(TRUE,ISBLANK(B1:B3))",
      "TYPE(INDEX({1;2;3},2,1))",
      "TYPE(INDEX(SEQUENCE(3),2,1))",
      "TYPE(INDEX(A1:A3,2))",
      "ROWS(INDEX(SEQUENCE(3),2))",
      "ISREF(INDEX(SEQUENCE(3),2))",
      "SUM(CHOOSE({1;2},A1,A2))",
      "SUM(ABS({-1,-2}))",
      "SUM(N(FILTER(A1:A3,A1:A3>0)))",
    ].forEach((body) => assert.equal(legacy(body), body, body));
  });

  it("writes the cells Excel saved in IronCalc's workbooks as Excel 365 shows them", () => {
    const cases: Record<string, string> = {
      "$AD$47:$AH$47": "@$AD$47:$AH$47",
      "FLOOR($A3,$AD$47:$AH$47)": "FLOOR($A3,@$AD$47:$AH$47)",
      "L:L": "@L:L",
      "ROW(L3:Q8)": "@ROW(L3:Q8)",
      "ROW(INDIRECT(J4))": "@ROW(INDIRECT(J4))",
      "DAYS(F:F,B42)": "DAYS(@F:F,B42)",
      'Sheet2!$B$1:$B$3&"x"': '@Sheet2!$B$1:$B$3&"x"',
      "'My data'!1:1*2": "@'My data'!1:1*2",
    };
    Object.entries(cases).forEach(([body, expected]) => assert.equal(legacy(body), expected, body));
  });

  it("keeps a written @ and adds none under it", () => {
    ["@A1:A3", "@TRANSPOSE(@A1:A3)", "SUM(@A1:A3*2)"].forEach((body) => assert.equal(legacy(body), body, body));
  });

  it("keeps as written what it leaves out: names, LET and LAMBDA, OFFSET or INDIRECT over an array, INDEX picking by one", () => {
    [
      "Rate*A1:A3",
      "LET(a,A1:A3,a)",
      "LAMBDA(x,x+1)(A1:A3)",
      "OFFSET(A1,{0;1},0)+A1:A3",
      "INDIRECT(B1:B2)+A1:A3",
      "OFFSET(A1,A1:A3,0)",
      "SUM(SUBTOTAL(9,INDEX(A1:B3,0,{1,2})))+A1:A3",
      "XLOOKUP({1;3},A1:A5,B1:B5)",
    ].forEach((body) => assert.equal(legacy(body), body, body));
  });

  it("keeps as written a formula whose @ this engine would not read as standing before the whole node", () => {
    ["A1 : A3", "A1:A3 B2:C2", "A1:Sheet2!A3", "A1:INDEX(B1:B3,2)", "Jan:Mar!A1"].forEach((body) => assert.equal(legacy(body), body, body));
  });

  it("answers abnormal input as it is", () => {
    ["", "=", "=SUM(", "=)", '="A1:A3"', "=1+", "=A1:A3)", "={1,2"].forEach((formula) => assert.equal(withLegacyIntersections(formula), formula, formula));
    assert.equal(withLegacyIntersections("A1:A3"), "@A1:A3");
  });
});

// A generator of legacy-shaped formulas: references of every kind, constants, operators and the built-ins whose
// parameter classes differ, nested.
const ATOMS = ["B2", "$A$1", "A1:A3", "C1:E1", "$B$2:$D$4", "A:A", "2:3", "Sheet2!A1:B4", "{1,2}", "{1;2;3}", "2", '"x"', "TRUE"];
const CALLS: readonly [string, number, number][] = [
  ["SUM", 1, 3],
  ["ABS", 1, 1],
  ["INDEX", 2, 3],
  ["ROW", 0, 1],
  ["COLUMN", 1, 1],
  ["TRANSPOSE", 1, 1],
  ["FLOOR", 2, 2],
  ["IF", 2, 3],
  ["IFERROR", 2, 2],
  ["SUMPRODUCT", 1, 2],
  ["VLOOKUP", 3, 4],
  ["CHOOSE", 2, 3],
  ["N", 1, 1],
  ["ISREF", 1, 1],
  ["MMULT", 2, 2],
  ["SEQUENCE", 1, 2],
  ["MATCH", 2, 3],
  ["COUNTIF", 2, 2],
  ["LEN", 1, 1],
  ["AGGREGATE", 3, 4],
  ["XLOOKUP", 3, 3],
  ["OFFSET", 3, 5],
];
const OPERATORS = ["+", "-", "*", "/", "&", "=", "^"];
// The chance of each kind of node, as cumulative thresholds: an atom, a binary operator, a sign, brackets, else a call.
const ATOM_BELOW = 0.3;
const OPERATOR_BELOW = 0.55;
const SIGN_BELOW = 0.62;
const BRACKETS_BELOW = 0.68;

function generated(random: Random, depth: number): string {
  const roll = random();
  if (depth === 0 || roll < ATOM_BELOW) return pick(random, ATOMS);
  if (roll < OPERATOR_BELOW) return `${generated(random, depth - 1)}${pick(random, OPERATORS)}${generated(random, depth - 1)}`;
  if (roll < SIGN_BELOW) return `-${generated(random, depth - 1)}`;
  if (roll < BRACKETS_BELOW) return `(${generated(random, depth - 1)})`;
  const [name, fewest, most] = pick(random, CALLS);
  const count = fewest + Math.floor(random() * (most - fewest + 1));
  return `${name}(${Array.from({ length: count }, () => generated(random, depth - 1)).join(",")})`;
}

/** Where each `@` of `written` stands in `body`, the text it was written into, as a character offset. */
const insertedAt = (written: string): number[] =>
  Array.from(written).flatMap((char, index, chars) => (char === "@" ? [index - chars.slice(0, index).filter((each) => each === "@").length] : []));

/** The shapes of the nodes of `body` whose text starts at each character offset. */
function shapesByOffset(body: string): Map<number, string[]> {
  const starts = new Map<FormulaNode, number>();
  parseExcelFormula(body, "typed", starts);
  const tokens = formulaTokens(body);
  const offsetOf = (index: number): number => tokens.slice(0, index).reduce((sum, token) => sum + token.text.length, 0);
  const byOffset = new Map<number, string[]>();
  starts.forEach((index, node) => byOffset.set(offsetOf(index), [...(byOffset.get(offsetOf(index)) ?? []), shapeOf(node)]));
  return byOffset;
}

describe(`withLegacyIntersections over generated legacy formulas (seed ${SEED})`, () => {
  const random = seededRandom(SEED);
  const formulas = Array.from({ length: GENERATED_FORMULAS }, () => generated(random, MAX_DEPTH));

  it("only inserts @, and only before a node that may give several values", () => {
    formulas.forEach((body) => {
      const written = legacy(body);
      assert.equal(written.replaceAll("@", ""), body, seedNote(body));
      const shapes = shapesByOffset(body);
      insertedAt(written).forEach((offset) =>
        assert.ok(
          shapes.get(offset)?.some((shape) => shape !== "scalar"),
          seedNote(body),
        ),
      );
    });
  });

  it("adds nothing to a formula it has already written", () => {
    formulas.forEach((body) => assert.equal(legacy(legacy(body)), legacy(body), seedNote(body)));
  });

  it("leaves a formula of single values alone", () => {
    formulas
      .filter((body) => nodesOf(parseExcelFormula(body) ?? { kind: "missing" }).every((node) => shapeOf(node) === "scalar"))
      .forEach((body) => assert.equal(legacy(body), body, seedNote(body)));
  });
});
