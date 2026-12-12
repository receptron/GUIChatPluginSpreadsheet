// The simplex method and branch and bound, against answers worked by hand and against every vertex
// or whole point of small generated problems.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { solveLinear, type LinearProgram, type LinearRow } from "../../../src/engine/functions/simplex-math.js";
import { BRANCH_NODES, solveWhole } from "../../../src/engine/functions/branch-and-bound-math.js";
import { seededRandom } from "../../engine/seededRandom.js";

const row = (coefficients: number[], op: LinearRow["op"], rhs: number): LinearRow => ({ coefficients, op, rhs });
const CLOSE = 1e-9;
const near = (actual: number, expected: number): boolean => Math.abs(actual - expected) <= CLOSE * Math.max(1, Math.abs(expected));

describe("solveLinear", () => {
  it("finds a textbook optimum at a vertex", () => {
    const result = solveLinear({ objective: [3, 5], rows: [row([1, 0], "<=", 4), row([0, 2], "<=", 12), row([3, 2], "<=", 18)] });
    assert.equal(result.kind, "optimal");
    if (result.kind === "optimal") {
      assert.deepEqual(result.x, [2, 6]);
      assert.equal(result.value, 36);
    }
  });

  it("meets ≥ and = rows and right-hand sides below zero", () => {
    const result = solveLinear({ objective: [-1, -1], rows: [row([1, 2], ">=", 4), row([-3, -1], "<=", -6), row([1, -1], "=", 0)] });
    assert.equal(result.kind, "optimal");
    if (result.kind === "optimal") assert.ok(near(result.value, -3) && near(result.x[0] ?? 0, 1.5), JSON.stringify(result));
  });

  it("says infeasible and unbounded", () => {
    assert.deepEqual(solveLinear({ objective: [1], rows: [row([1], "<=", 1), row([1], ">=", 2)] }), { kind: "infeasible" });
    assert.deepEqual(solveLinear({ objective: [1, 1], rows: [row([1, -1], "<=", 1)] }), { kind: "unbounded" });
  });

  it("does not cycle on Beale's example, where the largest-gain rule cycles for ever", () => {
    const result = solveLinear({
      objective: [0.75, -150, 0.02, -6],
      rows: [row([0.25, -60, -0.04, 9], "<=", 0), row([0.5, -90, -0.02, 3], "<=", 0), row([0, 0, 1, 0], "<=", 1)],
    });
    assert.equal(result.kind, "optimal");
    if (result.kind === "optimal") assert.ok(near(result.value, 0.05), JSON.stringify(result));
  });

  it("drops a redundant equality row and still solves", () => {
    const result = solveLinear({ objective: [1, 2], rows: [row([1, 1], "=", 3), row([2, 2], "=", 6), row([0, 1], "<=", 2)] });
    assert.equal(result.kind, "optimal");
    if (result.kind === "optimal") assert.ok(near(result.value, 5));
  });

  it("stops when told to", () => {
    assert.deepEqual(
      solveLinear({ objective: [3, 5], rows: [row([1, 0], "<=", 4)] }, () => true),
      { kind: "limit" },
    );
  });

  it("answers an empty program: x = 0", () => {
    assert.deepEqual(solveLinear({ objective: [-1, -2], rows: [] }), { kind: "optimal", x: [0, 0], value: 0, prices: { rows: [], variables: [-1, -2] } });
  });
});

describe("solveWhole", () => {
  it("finds a knapsack's best whole choice, not the rounded relaxation", () => {
    const capacity = row([5, 7, 4, 3], "<=", 14);
    const ones = [0, 1, 2, 3].map((index) =>
      row(
        [0, 1, 2, 3].map((at) => (at === index ? 1 : 0)),
        "<=",
        1,
      ),
    );
    const wholes = [0, 1, 2, 3].map((index) => [0, 1, 2, 3].map((at) => (at === index ? 1 : 0)));
    const result = solveWhole({ objective: [8, 11, 6, 4], rows: [capacity, ...ones] }, wholes);
    assert.deepEqual(result.kind === "optimal" ? [result.x, result.value] : result, [[0, 1, 1, 1], 21]);
  });

  it("says unbounded only when a whole point is feasible", () => {
    const free = row([0, 1], ">=", 0);
    assert.deepEqual(solveWhole({ objective: [0, 1], rows: [row([1, 0], "=", 0.5), free] }, [[1, 0]]), { kind: "infeasible" });
    assert.deepEqual(solveWhole({ objective: [0, 1], rows: [row([1, 0], "=", 2), free] }, [[1, 0]]), { kind: "unbounded" });
  });

  it("says infeasible when no whole point fits, and stops when told to", () => {
    assert.deepEqual(solveWhole({ objective: [1], rows: [row([1], ">=", 0.2), row([1], "<=", 0.8)] }, [[1]]), { kind: "infeasible" });
    assert.deepEqual(
      solveWhole({ objective: [1, 1], rows: [row([2, 2], "<=", 7)] }, [[1, 0]], () => true),
      { kind: "limit" },
    );
    assert.ok(BRANCH_NODES > 0);
  });
});

const dot2 = (a: number[], x: number[]): number => (a[0] ?? 0) * (x[0] ?? 0) + (a[1] ?? 0) * (x[1] ?? 0);

/** Whether x meets every row of the program and is 0 or more. */
const feasibleAt = (program: LinearProgram, x: number[]): boolean =>
  x.every((value) => value >= -CLOSE) &&
  program.rows.every((each) => {
    const [lhs, slack] = [dot2(each.coefficients, x), CLOSE * Math.max(1, Math.abs(each.rhs))];
    return each.op === "<=" ? lhs <= each.rhs + slack : each.op === ">=" ? lhs >= each.rhs - slack : Math.abs(lhs - each.rhs) <= slack;
  });

/** Where each pair of the program's lines meet, the axes included. */
function crossings(program: LinearProgram): number[][] {
  const lines = [...program.rows.map((each) => ({ a: each.coefficients, b: each.rhs })), { a: [1, 0], b: 0 }, { a: [0, 1], b: 0 }];
  return lines.flatMap((first, index) =>
    lines.slice(index + 1).flatMap((second) => {
      const [a, b, c, d] = [first.a[0] ?? 0, first.a[1] ?? 0, second.a[0] ?? 0, second.a[1] ?? 0];
      const determinant = a * d - b * c;
      return Math.abs(determinant) < CLOSE ? [] : [[(first.b * d - b * second.b) / determinant, (a * second.b - first.b * c) / determinant]];
    }),
  );
}

/** The best objective over a two-variable problem's feasible vertices, or null when it has none. */
function bestVertex(program: LinearProgram): number | null {
  const values = crossings(program)
    .filter((x) => feasibleAt(program, x))
    .map((x) => dot2(program.objective, x));
  return values.length === 0 ? null : Math.max(...values);
}

const SEED = Number(process.env["SIMPLEX_SEED"] ?? Date.now() % 1_000_000) || 1;
const PROBLEMS = 300;
const BOX = 10;

describe(`generated bounded problems (seed ${SEED}; rerun with SIMPLEX_SEED)`, () => {
  it("the simplex's optimum is the best feasible vertex, and it is infeasible exactly when no vertex is feasible", () => {
    const random = seededRandom(SEED);
    const integer = (low: number, high: number): number => low + Math.floor(random() * (high - low + 1));
    Array.from({ length: PROBLEMS }).forEach((_, index) => {
      const ops: LinearRow["op"][] = ["<=", "<=", ">=", "="];
      const rows = [
        ...Array.from({ length: integer(1, 3) }, () => row([integer(-4, 6), integer(-4, 6)], ops[integer(0, 3)] ?? "<=", integer(-5, 20))),
        row([1, 0], "<=", BOX),
        row([0, 1], "<=", BOX),
      ];
      const program = { objective: [integer(-5, 5), integer(-5, 5)], rows };
      const result = solveLinear(program);
      const best = bestVertex(program);
      const label = `seed ${SEED}, problem ${index}: ${JSON.stringify(program)} gave ${JSON.stringify(result)}`;
      if (best === null) assert.equal(result.kind, "infeasible", label);
      else assert.ok(result.kind === "optimal" && near(result.value, best), label);
    });
  });
});
