// The prices the simplex reads from its final tableau: each row's (the objective's gain per unit its
// right-hand side rises) and each variable's reduced cost, against hand-worked duals and, over
// generated programs, against what any optimal dual must satisfy.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { solveLinear, type LinearProgram, type LinearRow } from "../../../src/engine/functions/simplex-math.js";
import { solveWhole } from "../../../src/engine/functions/branch-and-bound-math.js";
import { forTrials, pick, type Random } from "../../engine/seededRandom.js";

const row = (coefficients: number[], op: LinearRow["op"], rhs: number): LinearRow => ({ coefficients, op, rhs });
const CLOSE = 1e-7;
const near = (actual: number, expected: number): boolean => Math.abs(actual - expected) <= CLOSE * Math.max(1, Math.abs(expected));
const nearAll = (actual: number[], expected: number[]): boolean =>
  actual.length === expected.length && actual.every((value, index) => near(value, expected[index] ?? 0));

function pricesOf(program: LinearProgram): { x: number[]; value: number; rows: number[]; variables: number[] } {
  const result = solveLinear(program);
  if (result.kind !== "optimal" || result.prices === undefined) throw new Error(`no optimum: ${JSON.stringify(result)}`);
  return { x: result.x, value: result.value, ...result.prices };
}

describe("the prices at a linear optimum", () => {
  it("are the textbook duals: max 3x + 5y, x <= 4, 2y <= 12, 3x + 2y <= 18", () => {
    const prices = pricesOf({ objective: [3, 5], rows: [row([1, 0], "<=", 4), row([0, 2], "<=", 12), row([3, 2], "<=", 18)] });
    assert.ok(nearAll(prices.rows, [0, 1.5, 1]) && nearAll(prices.variables, [0, 0]), JSON.stringify(prices));
  });

  it("price >= and = rows, and a row flipped to a right side of 0 or more, by the row as written", () => {
    const prices = pricesOf({ objective: [-1, -1], rows: [row([1, 2], ">=", 4), row([-3, -1], "<=", -6), row([1, -1], "=", 0)] });
    assert.ok(near(prices.value, -3), JSON.stringify(prices));
    const rhs = [4, -6, 0];
    assert.ok(
      near(
        prices.rows.reduce((total, price, index) => total + price * (rhs[index] ?? 0), 0),
        prices.value,
      ),
      JSON.stringify(prices),
    );
    assert.ok((prices.rows[1] ?? 0) >= -CLOSE, "a binding <= row in a max problem is worth 0 or more");
  });

  it("give a variable left at 0 its loss per unit, and a redundant equality still prices the program", () => {
    const prices = pricesOf({ objective: [1, 2, -1], rows: [row([1, 1, 0], "=", 3), row([2, 2, 0], "=", 6), row([0, 1, 0], "<=", 2)] });
    assert.ok(near(prices.variables[2] ?? 0, -1), JSON.stringify(prices));
    assert.ok(
      near(
        prices.rows.reduce((total, price, index) => total + price * ([3, 6, 2][index] ?? 0), 0),
        5,
      ),
      JSON.stringify(prices),
    );
  });

  it("are given for no rows, and not by branch and bound", () => {
    assert.deepEqual(pricesOf({ objective: [-1, -2], rows: [] }).variables, [-1, -2]);
    const whole = solveWhole({ objective: [1], rows: [row([2], "<=", 3)] }, [[1]]);
    assert.equal(whole.kind === "optimal" ? whole.prices : "none", undefined);
  });
});

const PRICE_SEED = 1488;
const TRIALS = 300;
const OPS: LinearRow["op"][] = ["<=", "<=", ">=", "="];
const integer = (random: Random, low: number, high: number): number => low + Math.floor(random() * (high - low + 1));

function generated(random: Random): LinearProgram {
  const variables = integer(random, 1, 5);
  const coefficients = (): number[] => Array.from({ length: variables }, () => integer(random, -3, 6));
  const rows = Array.from({ length: integer(random, 0, 5) }, () => row(coefficients(), pick(random, OPS), integer(random, -4, 30)));
  return { objective: Array.from({ length: variables }, () => integer(random, -5, 9)), rows };
}

const dot = (a: number[], x: number[]): number => a.reduce((total, value, index) => total + value * (x[index] ?? 0), 0);

/** What every optimal dual meets: the sign each row's comparison allows, no gain left in any variable,
 *  complementary slackness, and strong duality (the objective equals the prices times the right sides). */
function dualProblem(program: LinearProgram, prices: ReturnType<typeof pricesOf>): string | null {
  const signs = program.rows.every((each, index) => {
    const price = prices.rows[index] ?? 0;
    return each.op === "<=" ? price >= -CLOSE : each.op === ">=" ? price <= CLOSE : true;
  });
  if (!signs) return "a row's price has the wrong sign";
  if (prices.variables.some((cost) => cost > CLOSE)) return "a variable still gains";
  const reduced = program.objective.map(
    (cost, column) => cost - program.rows.reduce((total, each, index) => total + (prices.rows[index] ?? 0) * (each.coefficients[column] ?? 0), 0),
  );
  if (!nearAll(prices.variables, reduced)) return "the reduced costs are not c - y·A";
  const slack = program.rows.some((each, index) => Math.abs(dot(each.coefficients, prices.x) - each.rhs) > CLOSE && Math.abs(prices.rows[index] ?? 0) > CLOSE);
  if (slack || prices.x.some((value, index) => value > CLOSE && Math.abs(prices.variables[index] ?? 0) > CLOSE)) return "complementary slackness fails";
  return near(
    dot(
      prices.rows,
      program.rows.map((each) => each.rhs),
    ),
    prices.value,
  )
    ? null
    : "strong duality fails";
}

describe(`over generated programs (seed ${PRICE_SEED})`, () => {
  it("every optimum's prices are an optimal dual", () => {
    const seen = { optimal: 0 };
    forTrials(PRICE_SEED, TRIALS, (random) => {
      const program = generated(random);
      const result = solveLinear(program);
      if (result.kind !== "optimal") return;
      seen.optimal += 1;
      const problem = dualProblem(program, pricesOf(program));
      assert.equal(problem, null, `seed ${PRICE_SEED}: ${JSON.stringify(program)}`);
    });
    assert.ok(seen.optimal > TRIALS / 4, `only ${seen.optimal} optimal programs`);
  });
});
