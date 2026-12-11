// A solve's sensitivity report: each constraint row binding or its slack, its shadow price, and each
// changing cell's reduced cost, checked against scipy's linprog marginals (fixtures/solver-reference.json)
// and against Excel's Sensitivity Report for its Solver sample "Product mix".

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { solveCells, type SolveRequest } from "../../src/core/solveCells.js";
import { priceText, sensitivityText } from "../../src/core/solveSensitivityText.js";
import { sensitivityOf } from "../../src/core/solver/sensitivity.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { sheet } from "./writtenSheet.js";
import { CASES, MIX, PRODUCT_MIX, requestOf, workbookOf, type ReferenceCase } from "./solverReference.js";
import { workClock } from "./solverClock.js";

const solveOne = (sheets: SpreadsheetSheet[], request: SolveRequest): string => solveCells(sheets, [request], undefined, workClock().now)[0] ?? "";
const CLOSE = 1e-8;
const near = (actual: number, expected: number): boolean => Math.abs(actual - expected) <= CLOSE * Math.max(1, Math.abs(expected));

/** The shadow prices and reduced costs a reply gives, in order. */
function reportOf(text: string): { shadowPrices: number[]; reducedCosts: number[]; binding: boolean[] } {
  const rows = [...text.matchAll(/Model!B\d+ (?:<=|>=|=) \S+ (binding|slack \S+), shadow price (\S+?);/g)];
  const costs = /reduced costs (.*?)\. \d+ calculations/.exec(text)?.[1] ?? "";
  return {
    shadowPrices: rows.map((match) => Number(match[2])),
    reducedCosts: costs.split(", ").map((part) => Number(part.split(" ")[1])),
    binding: rows.map((match) => match[1] === "binding"),
  };
}

const PRICED = CASES.filter(
  (reference): reference is ReferenceCase & { shadowPrices: number[]; reducedCosts: number[] } =>
    reference.shadowPrices !== undefined && reference.reducedCosts !== undefined,
);

describe("sensitivity checked against scipy's linprog marginals", () => {
  it("has priced cases, most of them with unique prices", () =>
    assert.ok(PRICED.filter((reference) => reference.pricesUnique === true).length > PRICED.length / 2));
  PRICED.forEach((reference) => {
    it(`${reference.name}${reference.pricesUnique === true ? "" : " (degenerate: prices checked by duality)"}`, () => {
      const text = solveOne(workbookOf(reference), { ...requestOf(reference), sensitivity: true });
      const report = reportOf(text);
      assert.equal(report.shadowPrices.length, reference.constraints.length, text);
      if (reference.pricesUnique === true) {
        assert.ok(
          report.shadowPrices.every((price, index) => near(price, reference.shadowPrices[index] ?? 0)),
          `${text}\nscipy: ${JSON.stringify(reference.shadowPrices)}`,
        );
        assert.ok(
          report.reducedCosts.every((cost, index) => near(cost, reference.reducedCosts[index] ?? 0)),
          `${text}\nscipy: ${JSON.stringify(reference.reducedCosts)}`,
        );
      }
      const dual = report.shadowPrices.reduce((total, price, index) => total + price * (reference.constraints[index]?.rhs ?? 0), 0);
      assert.ok(near(dual, reference.value ?? Number.NaN), `strong duality: ${dual} against ${reference.value}\n${text}`);
      assert.ok(
        report.shadowPrices.every((price, index) => report.binding[index] === true || price === 0),
        `a row with slack has a price\n${text}`,
      );
    });
  });
});

describe("asking for sensitivity", () => {
  const frozen = (): number => 0;
  const replyOf = (reference: ReferenceCase, extra: Partial<SolveRequest>): string =>
    solveCells(workbookOf(reference), [{ ...requestOf(reference), ...extra }], undefined, frozen)[0] ?? "";

  it("changes nothing else in a linear reference case's reply: false or absent is the reply without it, true only adds its sentence", () => {
    CASES.filter((reference) => reference.kind === "linear").forEach((reference) => {
      const plain = replyOf(reference, {});
      assert.equal(replyOf(reference, { sensitivity: false }), plain, reference.name);
      const added = replyOf(reference, { sensitivity: true }).replace(/ (?:No sensitivity report|Sensitivity \()[^]*?\.(?= \d+ calculations\.)/, "");
      assert.equal(added, plain, reference.name);
    });
  });
});

describe("sensitivity over a sheet", () => {
  it("gives Excel's Sensitivity Report for its product mix sample", () => {
    const text = solveOne(PRODUCT_MIX, { ...MIX, sensitivity: true });
    assert.match(
      text,
      /Every constraint is met\. Sensitivity \(a shadow price is the objective's change per unit a constraint's right side rises; a reduced cost, per unit a changing cell is forced up from the bound it sits at\): Parts!F1 <= Parts!E1 slack 50, shadow price 0; Parts!F2 <= Parts!E2 slack 50, shadow price 0; Parts!F3 <= Parts!E3 binding, shadow price 12\.5; Parts!F4 <= Parts!E4 slack 50, shadow price 0; Parts!F5 <= Parts!E5 binding, shadow price 25; reduced costs Plan!B2 0, Plan!C2 0, Plan!D2 -2\.5\. \d+ calculations\./,
    );
  });

  it("is in the objective's own units when minimising: a binding lower bound costs what one more unit costs", () => {
    const text = solveOne(PRODUCT_MIX, { ...MIX, goal: "min", constraints: [...(MIX.constraints ?? []), "Plan!B2:D2 >= 10"] });
    assert.doesNotMatch(text, /Sensitivity/);
    const priced = solveOne(PRODUCT_MIX, { ...MIX, goal: "min", constraints: [...(MIX.constraints ?? []), "Plan!B2:D2 >= 10"], sensitivity: true });
    assert.match(priced, /Plan!B2 >= 10 binding, shadow price 75; Plan!C2 >= 10 binding, shadow price 50; Plan!D2 >= 10 binding, shadow price 35;/);
  });

  it("is left out with the reason for int or bin cells, the goal value, and a model that is not linear", () => {
    assert.match(
      solveOne(PRODUCT_MIX, { ...MIX, constraints: ["Parts!F1:F5 <= 333", "Plan!B2:D2 int"], sensitivity: true }),
      /Every constraint is met\. No sensitivity report: int and bin cells/,
    );
    assert.match(solveOne(PRODUCT_MIX, { ...MIX, goal: "value", value: 15000, sensitivity: true }), /No sensitivity report for the goal "value"/);
    const curved = structuredClone(PRODUCT_MIX);
    const plan = curved[0];
    if (plan) plan.data[3] = [{ v: "Profit" }, { v: "=75*B2^0.9+50*C2^0.9+35*D2^0.9" }];
    assert.match(
      solveOne(curved, { ...MIX, sensitivity: true }),
      /: a local optimum .*Every constraint is met\. No sensitivity report: the model is not linear/,
    );
  });

  it("is not given when nothing is found or the workbook does not hold to the answer", () => {
    const sheets = [sheet("S", [[0, 0, "=A1+B1", "=IF(A1>5,100,A1)", "=A1"]])];
    assert.doesNotMatch(solveOne(sheets, { objective: "C1", goal: "max", changing: ["A1:B1"], sensitivity: true }), /sensitivity/i);
    assert.doesNotMatch(solveOne(sheets, { objective: "D1", goal: "max", changing: ["A1"], constraints: ["E1 <= 10"], sensitivity: true }), /sensitivity/i);
  });

  it("reports a row with a slack inside the feasibility tolerance as slack, not binding", () => {
    const sheets = [sheet("S", [[0, "=A1", "=A1"]])];
    const text = solveOne(sheets, { objective: "B1", goal: "max", changing: ["A1"], constraints: ["C1 <= 1", "C1 <= 1.0000005"], sensitivity: true });
    assert.match(text, /S!C1 <= 1 binding, shadow price 1; S!C1 <= 1\.0000005 slack 5e-7, shadow price 0;/);
  });

  it("gives a free cell's reduced cost and an equality row as binding", () => {
    const sheets = [sheet("S", [[0, 0, "=A1+2*B1", "=A1-B1", "=A1+B1"]])];
    const text = solveOne(sheets, {
      objective: "C1",
      goal: "max",
      changing: ["A1:B1"],
      constraints: ["D1 = 1", "E1 <= 5"],
      nonNegative: false,
      sensitivity: true,
    });
    assert.match(text, /S!A1 = 3, S!B1 = 2; S!C1 is then 7\./);
    assert.match(text, /S!D1 = 1 binding, shadow price -0\.5; S!E1 <= 5 binding, shadow price 1\.5; reduced costs S!A1 0, S!B1 0\./);
  });
});

describe("the sensitivity sentence", () => {
  const rows = [
    { written: "M!A1 <= 3", binding: true, slack: 0 },
    { written: "M!A2 >= M!B2", binding: false, slack: 0.1 + 0.2 },
  ];

  it("writes prices rounded past the simplex's last places, and 0 without a sign", () => {
    assert.deepEqual([priceText(12.499999999999998), priceText(-1e-12), priceText(0.30000000000000004), priceText(-2.5)], ["12.5", "0", "0.3", "-2.5"]);
    assert.equal(priceText(1e-9), "1e-9");
  });

  it("lists every row then every changing cell", () => {
    assert.equal(
      sensitivityText(rows, ["M!C1"], { shadowPrices: [4.2, 0], reducedCosts: [-1] }),
      "Sensitivity (a shadow price is the objective's change per unit a constraint's right side rises; a reduced cost, per unit a changing cell is forced up from the bound it sits at): M!A1 <= 3 binding, shadow price 4.2; M!A2 >= M!B2 slack 0.3, shadow price 0; reduced costs M!C1 -1.",
    );
    assert.match(sensitivityText([], ["M!C1", "M!C2"], { shadowPrices: [], reducedCosts: [] }), /: reduced costs M!C1 0, M!C2 0\.$/);
  });

  it("maps program prices onto the model: the constraints' rows only, a variable's first column, negated when minimising", () => {
    const prices = { rows: [2, -3, 9], variables: [0, -4, 0] };
    const columns = [
      [1, 0, 0],
      [0, 1, -1],
    ];
    assert.deepEqual(sensitivityOf("max", prices, 2, columns), { shadowPrices: [2, -3], reducedCosts: [0, -4] });
    assert.deepEqual(sensitivityOf("min", prices, 2, columns), { shadowPrices: [-2, 3], reducedCosts: [0, 4] });
    assert.deepEqual(sensitivityOf("min", { rows: [], variables: [] }, 0, []), { shadowPrices: [], reducedCosts: [] });
  });
});
