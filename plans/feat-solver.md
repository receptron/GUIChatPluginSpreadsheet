# feat: Solver for agents (#1092)

## Goal

`presentSpreadsheet` takes an optional `solve` list. Each entry maximises, minimises or reaches a value in one formula cell by changing several cells, under constraints written as cell comparisons, as Excel's Solver does. The reply gives the values found, the objective then, and whether the answer is optimal, a local optimum, or not found and why. The workbook is not changed.

## Request

```json
{ "objective": "Model!D1", "goal": "max", "changing": ["Inputs!B1:B3"],
  "constraints": ["Model!E1:E5 <= Model!F1:F5", "Inputs!B1 >= 10", "Inputs!B2 int", "Inputs!B3 bin"], "nonNegative": true }
```

- `goal`: `max`, `min` or `value` (with `value`).
- A constraint is a cell or range compared (`<=`, `>=`, `=`) with a number, a cell, or a range of the same size; or a changing cell or range marked `int` or `bin`.
- `nonNegative` (default true, as Excel's "Make Unconstrained Variables Non-Negative"): a changing cell with no lower bound of its own (`cell >= …`, `cell = …`, `bin`) must be 0 or more.

## Method

The model is known only by its values: each trial writes the changing cells into a copy of the sheets (`valuesAfter`) and reads the objective and the constraint cells.

1. Linearity check (`solver/linearModel.ts`): slopes from one step along each variable, then checked at two further points. A model that passes is linear.
2. Linear: two-phase simplex on a dense tableau with Bland's rule (`solver/simplex.ts`), deterministic and cycle-free. Variables without a lower bound are the difference of two columns. Whole and binary cells by depth-first branch and bound (`solver/branchAndBound.ts`), bounded by a node count and the time limit. Answers: optimal, infeasible, unbounded, limit.
3. Not linear: an augmented Lagrangian loop around Nelder–Mead (`solver/augmentedLagrangian.ts`, `solver/nelderMead.ts`) from the cells' current values, bounded by calculations and time. Answers: a local optimum, no feasible values found, limit. `int`/`bin` with a model that is not linear is refused.
4. The answer is calculated in the workbook once more; a constraint the workbook does not meet there is reported (a model that looked linear but is not everywhere).

No new dependency.

## Decisions (recorded on #680)

- Methods: Simplex LP with branch and bound, and a bounded local method for nonlinear models. Excel's Evolutionary method is left out.
- Excel's default "Make Unconstrained Variables Non-Negative" is kept as the default.
- Integer constraints need a linear model.
- The feasibility tolerance follows Excel's default constraint precision, relative to the size of a constraint's sides. It is room for rounding in the values a search found, not a wider feasible set: the simplex decides whether a linear program is feasible with its own rounding tolerance only, as scipy's HiGHS does with its own.

## Tests

- `tests/tools/generate_solver_reference.py` → `tests/core/fixtures/solver-reference.json`: linear cases from `scipy.optimize.linprog`/`milp` (Excel's product-mix sample, diet, equality, infeasible, unbounded, free variables, whole numbers, a binary knapsack, seeded random cases) and nonlinear ones from `scipy.optimize.minimize(method="SLSQP")` (the product mix with diminishing returns, scipy's SLSQP example, a rectangle, a curve met exactly, a price, Rosenbrock). `tests/core/test_solveCells.ts` builds a workbook from each and compares status and objective.
- `tests/core/solver/test_simplex.ts`: hand-worked optima, infeasible, unbounded, Beale's cycling example, a redundant equality; generated two-variable problems against every feasible vertex. Branch and bound: a knapsack, a whole-infeasible problem, the stop.
- `tests/core/solver/test_localSearch.ts`: Nelder–Mead, the augmented Lagrangian, the linearity check, the constraint reader.
- `tests/core/test_solveCells.ts`: refusals, reply text, the goal `value`, ranges, the time limit, the workbook unchanged, and the reply through `presentSpreadsheet`.
