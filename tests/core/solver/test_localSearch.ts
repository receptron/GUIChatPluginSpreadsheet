// The local search for models that are not linear, the linearity check that chooses it, and how a
// constraint is read.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { nelderMead } from "../../../src/engine/functions/nelder-mead-math.js";
import { minimizeConstrained, violation, type ConstrainedValues } from "../../../src/core/solver/augmentedLagrangian.js";
import { linearModel } from "../../../src/core/solver/linearModel.js";
import { parseConstraint } from "../../../src/core/solver/solveConstraints.js";

const NELDER_MEAD = { evaluations: 2_000, valueTolerance: 1e-14, pointTolerance: 1e-10 };
const CONSTRAINED = { evaluations: 5_000, feasibility: 1e-6, objectiveTolerance: 1e-10 };
const CLOSE = 1e-6;
const near = (actual: number | undefined, expected: number): boolean => Math.abs((actual ?? Number.NaN) - expected) <= CLOSE * Math.max(1, Math.abs(expected));
const unconstrained = (objective: number): ConstrainedValues => ({ objective, inequalities: [], equalities: [] });

describe("nelderMead", () => {
  it("finds the bottom of Rosenbrock's valley from scipy's start", () => {
    const result = nelderMead(([x = 0, y = 0]) => 100 * (y - x * x) ** 2 + (1 - x) ** 2, [-1.2, 1], NELDER_MEAD);
    assert.ok(result.converged && near(result.x[0], 1) && near(result.x[1], 1), JSON.stringify(result));
  });

  it("reads a value that is no number as +∞, and stays within its calculations", () => {
    const result = nelderMead(([x = 0]) => (x < 0 ? Number.NaN : (x - 3) ** 2), [1], NELDER_MEAD);
    assert.ok(near(result.x[0], 3), JSON.stringify(result));
    const calls = { count: 0 };
    nelderMead(
      ([x = 0]) => {
        calls.count += 1;
        return Math.sin(x * 1e3);
      },
      [0.5],
      { ...NELDER_MEAD, evaluations: 50 },
    );
    assert.ok(calls.count <= 50, String(calls.count));
  });

  it("stops when told to", () => {
    const result = nelderMead(
      ([x = 0]) => x * x,
      [5],
      NELDER_MEAD,
      () => true,
    );
    assert.equal(result.converged, false);
  });
});

describe("minimizeConstrained", () => {
  it("meets an active inequality: the largest rectangle with a fixed perimeter", () => {
    const result = minimizeConstrained(([x = 0, y = 0]) => ({ objective: -x * y, inequalities: [x + y - 10, -x, -y], equalities: [] }), [1, 1], CONSTRAINED);
    assert.ok(result.kind === "local" && near(result.values.objective, -25), JSON.stringify(result));
  });

  it("meets an equality", () => {
    const result = minimizeConstrained(
      ([x = 0, y = 0]) => ({ objective: x * x + y * y, inequalities: [-x, -y], equalities: [x * y - 4] }),
      [1, 1],
      CONSTRAINED,
    );
    assert.ok(result.kind === "local" && near(result.values.objective, 8) && violation(result.values) <= CONSTRAINED.feasibility, JSON.stringify(result));
  });

  it("says infeasible when the constraints contradict each other", () => {
    const result = minimizeConstrained(([x = 0]) => ({ objective: x * x, inequalities: [x - 1, 2 - x], equalities: [] }), [0], CONSTRAINED);
    assert.ok(result.kind !== "local");
    assert.ok(result.kind === "infeasible" || result.kind === "limit", JSON.stringify(result));
  });

  it("measures a violation against the constraint's size", () => {
    const sizes = { inequalities: [1e9], equalities: [] };
    const breach = { objective: 0, inequalities: [0.5], equalities: [] };
    assert.equal(violation(breach), 0.5);
    assert.ok(violation({ ...breach, sizes }) <= CONSTRAINED.feasibility);
    const within = minimizeConstrained(([x = 0]) => ({ objective: (x - 2) ** 2, inequalities: [0.5], equalities: [], sizes }), [0], CONSTRAINED);
    assert.ok(within.kind === "local" && near(within.x[0], 2), JSON.stringify(within));
  });

  it("never calculates more often than its limit, whatever the limit and the number of variables", () => {
    const BUDGETS = 40;
    const DIMENSIONS = 3;
    Array.from({ length: BUDGETS }, (_, budget) => budget + 1).forEach((evaluations) => {
      Array.from({ length: DIMENSIONS }, (_, index) => index + 1).forEach((dimensions) => {
        const calls = { count: 0 };
        const rugged = (x: number[]): ConstrainedValues => {
          calls.count += 1;
          return unconstrained(x.reduce((total, value) => total + Math.sin(value * 1e3), 0));
        };
        const result = minimizeConstrained(
          rugged,
          Array.from({ length: dimensions }, () => 1),
          { ...CONSTRAINED, evaluations },
        );
        assert.ok(calls.count <= evaluations && result.evaluations === calls.count, `${evaluations}/${dimensions}: ${calls.count} ${JSON.stringify(result)}`);
      });
    });
  });

  it("says no number, and stops at its calculations and when told to", () => {
    assert.equal(minimizeConstrained(() => null, [0], CONSTRAINED).kind, "no number");
    const spent = minimizeConstrained(([x = 0]) => unconstrained(Math.sin(x * 1e3)), [0.5], { ...CONSTRAINED, evaluations: 100 });
    assert.ok(spent.evaluations <= 100, JSON.stringify(spent));
    assert.notEqual(
      minimizeConstrained(
        ([x = 0]) => unconstrained((x - 2) ** 2),
        [0],
        CONSTRAINED,
        () => true,
      ).kind,
      "local",
    );
  });
});

describe("linearModel", () => {
  it("reads a linear model's constants and slopes", () => {
    const check = linearModel(([x = 0, y = 0]) => [3 * x - 2 * y + 7, x + 1], [4, -2]);
    assert.equal(check.kind, "linear");
    if (check.kind === "linear") {
      assert.deepEqual(check.model.slopes, [
        [3, -2],
        [1, 0],
      ]);
      assert.deepEqual(check.model.constants, [7, 1]);
    }
  });

  it("finds a product, a power and a kink not linear, and a value that is no number", () => {
    assert.equal(linearModel(([x = 0, y = 0]) => [x * y], [1, 1]).kind, "not linear");
    assert.equal(linearModel(([x = 0]) => [x ** 0.9], [100]).kind, "not linear");
    assert.equal(linearModel(([x = 0]) => [Math.max(x, 2)], [1]).kind, "not linear");
    assert.equal(linearModel(() => null, [1]).kind, "no number");
    assert.equal(linearModel(([x = 0]) => (x > 1 ? null : [x]), [0]).kind, "not linear");
  });
});

describe("parseConstraint", () => {
  it("reads comparisons with a number or a reference on the right", () => {
    assert.deepEqual(parseConstraint("Model!E1 <= 100"), { left: "Model!E1", op: "<=", right: { number: 100 } });
    assert.deepEqual(parseConstraint(" Inputs!B1:B3>=-2.5 "), { left: "Inputs!B1:B3", op: ">=", right: { number: -2.5 } });
    assert.deepEqual(parseConstraint("Model!E2 = Model!F2"), { left: "Model!E2", op: "=", right: { reference: "Model!F2" } });
    assert.deepEqual(parseConstraint("'Q1 Data'!A1 <= 'Q1 Data'!B1"), { left: "'Q1 Data'!A1", op: "<=", right: { reference: "'Q1 Data'!B1" } });
  });

  it("reads int and bin marks, in any case", () => {
    assert.deepEqual(parseConstraint("Inputs!B1 int"), { left: "Inputs!B1", kind: "int" });
    assert.deepEqual(parseConstraint("Inputs!B1:B3 INTEGER"), { left: "Inputs!B1:B3", kind: "int" });
    assert.deepEqual(parseConstraint("Inputs!B2 Binary"), { left: "Inputs!B2", kind: "bin" });
  });

  it("says why it cannot read anything else", () => {
    ["Model!E1 < 100", "Model!E1", "", "<= 5", "Model!E1 >="].forEach((text) => assert.equal(typeof parseConstraint(text), "string", text));
  });
});
