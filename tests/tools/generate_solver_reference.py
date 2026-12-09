# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.5.2", "scipy==1.18.1"]
# ///
"""Reference answers for presentSpreadsheet's `solve`, from scipy.optimize.

Writes tests/core/fixtures/solver-reference.json, which tests/core/test_solveCells.ts builds a
workbook from (the variables in Inputs!A1:An, the objective in Model!A1, each constraint's left side
in Model!B1, B2, ...) and compares the solver's answer against.

- Linear cases: scipy.optimize.linprog (method "highs") or, with whole-number variables,
  scipy.optimize.milp. Their status is optimal, infeasible or unbounded; milp's status 4 (HiGHS
  cannot tell infeasible from unbounded) is settled by solving the relaxation with linprog.
- Nonlinear cases: scipy.optimize.minimize (method "SLSQP") from the same start, a local optimum.

A formula is written once, with {i} for variable i: in the workbook it becomes Inputs!A(i+1), in
Python x[i], and ^ becomes **. Formulas use only + - * / ^ and numbers, so both read them alike.
Regenerate with:  python3 tests/tools/generate_solver_reference.py
(or uv run tests/tools/generate_solver_reference.py)
"""

import json
import random
import re
from pathlib import Path

import numpy as np
from scipy.optimize import LinearConstraint, Bounds, linprog, milp, minimize

SEED = 1092
RANDOM_LINEAR_CASES = 40
FEASIBILITY = 1e-6
OUT = Path(__file__).resolve().parents[1] / "core" / "fixtures" / "solver-reference.json"

rng = random.Random(SEED)
cases = []


def python_of(formula):
    return eval("lambda x: " + re.sub(r"\{(\d+)\}", r"x[\1]", formula.replace("^", "**")))


def linear_formula(coefficients):
    terms = [f"{c}*{{{i}}}" for i, c in enumerate(coefficients) if c != 0]
    return "+".join(terms).replace("+-", "-") if terms else "0*{0}"


def coefficients_of(formula, n):
    f = python_of(formula)
    zero = f([0.0] * n)
    return [f([1.0 if j == i else 0.0 for j in range(n)]) - zero for i in range(n)], zero


def linear_case(name, goal, n, objective, constraints, whole=(), binary=(), non_negative=True):
    c, _ = coefficients_of(objective, n)
    sign = -1 if goal == "max" else 1
    rows = []
    for lhs, op, rhs in constraints:
        a, a0 = coefficients_of(lhs, n)
        rows.append((a, op, rhs - a0))
    a = np.array([r[0] for r in rows], dtype=float) if rows else np.zeros((0, n))
    low = np.array([-np.inf if op == "<=" else rhs for _, op, rhs in rows])
    high = np.array([np.inf if op == ">=" else rhs for _, op, rhs in rows])
    lower = np.array([0.0 if non_negative else -np.inf] * n)
    upper = np.array([1.0 if i in binary else np.inf for i in range(n)])
    integrality = np.array([1 if i in whole or i in binary else 0 for i in range(n)])
    if integrality.any():
        res = milp(c=sign * np.array(c), constraints=[LinearConstraint(a, low, high)] if rows else [], integrality=integrality, bounds=Bounds(lower, upper))
        command = "scipy.optimize.milp"
        status = {0: "optimal", 2: "infeasible", 3: "unbounded"}.get(res.status)
        if res.status == 4:
            relaxed = relaxation(sign * np.array(c), a, low, high, lower, upper)
            status = "unbounded" if relaxed == 3 else "infeasible"
    else:
        res = linprog_of(sign * np.array(c), a, low, high, lower, upper)
        command = 'scipy.optimize.linprog(method="highs")'
        status = {0: "optimal", 2: "infeasible", 3: "unbounded"}[res.status]
    add(name, "linear", goal, n, [0] * n, objective, constraints, whole, binary, non_negative, command, status, res)


def linprog_of(c, a, low, high, lower, upper):
    a_ub, b_ub, a_eq, b_eq = [], [], [], []
    for row, lo, hi in zip(a, low, high):
        if lo == hi:
            a_eq.append(row)
            b_eq.append(hi)
            continue
        if np.isfinite(hi):
            a_ub.append(row)
            b_ub.append(hi)
        if np.isfinite(lo):
            a_ub.append(-row)
            b_ub.append(-lo)
    return linprog(c, A_ub=a_ub or None, b_ub=b_ub or None, A_eq=a_eq or None, b_eq=b_eq or None, bounds=list(zip([None if not np.isfinite(v) else v for v in lower], [None if not np.isfinite(v) else v for v in upper])), method="highs")


def relaxation(c, a, low, high, lower, upper):
    return linprog_of(c, a, low, high, lower, upper).status


def add(name, kind, goal, n, start, objective, constraints, whole, binary, non_negative, command, status, res):
    case = {
        "name": name,
        "kind": kind,
        "goal": goal,
        "variables": n,
        "start": start,
        "objective": objective,
        "constraints": [{"lhs": lhs, "op": op, "rhs": rhs} for lhs, op, rhs in constraints],
        "whole": list(whole),
        "binary": list(binary),
        "nonNegative": non_negative,
        "command": command,
        "status": status,
    }
    if status in ("optimal", "local"):
        x = [float(v) for v in res.x]
        case["x"] = x
        case["value"] = float(python_of(objective)(x))
    cases.append(case)


def nonlinear_case(name, goal, n, start, objective, constraints, non_negative=True):
    f = python_of(objective)
    sign = -1 if goal == "max" else 1
    scipy_constraints = []
    for lhs, op, rhs in constraints:
        g = python_of(lhs)
        if op == "<=":
            scipy_constraints.append({"type": "ineq", "fun": lambda x, g=g, rhs=rhs: rhs - g(x)})
        elif op == ">=":
            scipy_constraints.append({"type": "ineq", "fun": lambda x, g=g, rhs=rhs: g(x) - rhs})
        else:
            scipy_constraints.append({"type": "eq", "fun": lambda x, g=g, rhs=rhs: g(x) - rhs})
    bounds = [(0, None) if non_negative else (None, None)] * n
    res = minimize(lambda x: sign * f(x), np.array(start, dtype=float), method="SLSQP", bounds=bounds, constraints=scipy_constraints, options={"ftol": 1e-14, "maxiter": 1000})
    # Status 8 ("positive directional derivative for linesearch") is SLSQP stopping at the limit of
    # its precision at the optimum; the point is kept only when every constraint holds there.
    assert res.success or (res.status == 8 and all(c["fun"](res.x) >= -FEASIBILITY for c in scipy_constraints)), (name, res.message)
    add(name, "nonlinear", goal, n, start, objective, constraints, (), (), non_negative, 'scipy.optimize.minimize(method="SLSQP")', "local", res)


# Excel's Solver sample (Solvsamp.xlsx, "Product mix"): TVs, stereos and speakers from shared parts.
PARTS = [("{0}+{1}", 450), ("{0}", 250), ("2*{0}+2*{1}+{2}", 800), ("{0}+{1}", 450), ("2*{0}+{1}+{2}", 600)]
linear_case("product mix", "max", 3, "75*{0}+50*{1}+35*{2}", [(lhs, "<=", cap) for lhs, cap in PARTS])
nonlinear_case("product mix with diminishing returns", "max", 3, [100, 100, 100], "75*{0}^0.9+50*{1}^0.9+35*{2}^0.9", [(lhs, "<=", cap) for lhs, cap in PARTS])

linear_case("diet: the cheapest mix meeting minimums", "min", 3, "2*{0}+3.5*{1}+8*{2}", [("4*{0}+8*{1}+7*{2}", ">=", 32), ("1*{0}+3*{1}+9*{2}", ">=", 15), ("{0}+{1}+{2}", "<=", 9)])
linear_case("an equality: a budget spent in full", "max", 2, "3*{0}+5*{1}", [("{0}+2*{1}", "=", 14), ("3*{0}-{1}", ">=", 0), ("{0}-{1}", "<=", 2)])
linear_case("infeasible: more than the capacity allows", "max", 2, "{0}+{1}", [("{0}+{1}", "<=", 4), ("{0}", ">=", 5)])
linear_case("unbounded: nothing caps the profit", "max", 2, "2*{0}+{1}", [("{0}-{1}", "<=", 3)])
linear_case("free variables: a negative answer", "min", 2, "{0}+{1}", [("{0}-{1}", ">=", -4), ("{0}+2*{1}", ">=", -10), ("{0}", "<=", 7)], non_negative=False)
linear_case("whole numbers: units that cannot be split", "max", 2, "5*{0}+4*{1}", [("6*{0}+4*{1}", "<=", 24), ("{0}+2*{1}", "<=", 6)], whole=(0, 1))
linear_case("binary: a knapsack", "max", 4, "8*{0}+11*{1}+6*{2}+4*{3}", [("5*{0}+7*{1}+4*{2}+3*{3}", "<=", 14)], binary=(0, 1, 2, 3))

nonlinear_case("scipy's SLSQP example", "min", 2, [2, 0], "({0}-1)^2+({1}-2.5)^2", [("{0}-2*{1}", ">=", -2), ("-{0}-2*{1}", ">=", -6), ("-{0}+2*{1}", ">=", -2)])
nonlinear_case("the largest rectangle with a fixed perimeter", "max", 2, [1, 1], "{0}*{1}", [("{0}+{1}", "<=", 10)])
nonlinear_case("a curve met exactly", "min", 2, [1, 1], "{0}^2+{1}^2", [("{0}*{1}", "=", 4)])
nonlinear_case("the price that maximises profit", "max", 1, [5], "({0}-10)*(100-2*{0})", [])
nonlinear_case("Rosenbrock's valley", "min", 2, [-1.2, 1], "100*({1}-{0}^2)^2+(1-{0})^2", [], non_negative=False)

for index in range(RANDOM_LINEAR_CASES):
    n = rng.randint(2, 4)
    objective = linear_formula([rng.randint(-5, 9) for _ in range(n)])
    constraints = [(linear_formula([rng.randint(-3, 6) for _ in range(n)]), rng.choice(["<=", "<=", ">=", "="]), rng.randint(-4, 30)) for _ in range(rng.randint(1, 4))]
    whole = tuple(i for i in range(n) if rng.random() < 0.3)
    linear_case(f"random linear {index + 1}", rng.choice(["max", "min"]), n, objective, constraints, whole=whole)

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(cases, indent=1) + "\n")
print(f"wrote {len(cases)} cases to {OUT}")
