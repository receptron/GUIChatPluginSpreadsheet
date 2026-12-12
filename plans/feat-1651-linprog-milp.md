# Linear and mixed-integer programming as formulas: LINPROG and MILP (#1651)

Part of #1675.

## Goal

The `solve` tool already solves linear and whole-number programs over cells, but its simplex and branch and bound
live in `src/core/solver/`, which the engine may not import. Add two live formulas, as scipy 1.18.1 states them:

- `LINPROG(c, [A_ub], [b_ub], [A_eq], [b_eq], [bounds], [duals])`: minimise c·x subject to A_ub·x ≤ b_ub,
  A_eq·x = b_eq and the bounds, as `scipy.optimize.linprog(method="highs")`. Spills x, then the objective; with
  duals TRUE, then each inequality row's marginal (`ineqlin.marginals`) and each equality row's (`eqlin.marginals`).
- `MILP(c, [A_ub], [b_ub], [A_eq], [b_eq], [bounds], [integrality])`: the same program with the variables
  integrality marks (1) kept whole, as `scipy.optimize.milp`. Spills x, then the objective. No duals (milp gives none).
- The spill runs along c's orientation: down a column when c is a column, else along a row (MINIMIZE does the same with start).

## Reuse: the solver moves into the engine

- `src/core/solver/simplex.ts` → `src/engine/functions/simplex-math.ts` and `src/core/solver/branchAndBound.ts` →
  `src/engine/functions/branch-and-bound-math.ts`, moved without changing a line of logic (only the import path between
  them). `src/core` already imports from `src/engine`, so the `solve` tool, its sensitivity report and its tests import
  them from the new place; the engine imports nothing from `src/core` or `src/vue`.
- Proof the move changed nothing: the old files (copied from origin/main) and the moved ones run side by side over
  generated programs (≤, ≥ and = rows, negative right sides, whole-number expressions, infeasible and unbounded ones),
  whole results compared; and the old `solveProblem` beside the new one over generated linear models, so the `solve`
  tool's answers are unchanged. The generator and the property (the simplex's optimum is feasible and no worse than any
  generated feasible point) stay as a permanent test.

## Reading the arguments

- c: one row or one column of n numbers. A_ub and A_eq: m×n tables; b_ub and b_eq: m numbers in any one-line shape.
  Blank cells in c, A and b are 0, as SUMPRODUCT reads them; text or a logical is `#VALUE!`; an error cell is the answer.
- A matrix whose column count is not n, a right side whose length is not the matrix's row count, or one of a pair
  given without the other, is `#VALUE!`.
- bounds: left out is scipy's default (0, none) for every variable. One value is every variable's lower bound (no
  upper); a 1×2 pair applies to every variable; an n×2 table gives each variable's (lower, upper). As MINIMIZE reads a
  bound, a blank cell, `"inf"` / `"-inf"` or a value at or beyond ±1E+308 is no bound; other text and logicals are
  `#VALUE!` (stricter than MINIMIZE, which coerces them). Any other shape is `#VALUE!`.
  A lower bound of +inf or an upper of −inf is `#VALUE!`; a lower bound above its upper is infeasible (`#NUM!`), as scipy reports it.
- integrality: left out is every variable continuous; one value for every variable, or one per variable; each 0 or 1
  (scipy's 2 and 3, semi-continuous, are `#VALUE!`).

## Solving

- Bounds become simplex columns as the `solve` tool already does for free variables: x = l + y when the lower bound is
  finite (with a row y ≤ u − l when the upper is finite too), x = u − y when only the upper is, and x = y⁺ − y⁻ when
  neither is. A whole variable's bounds are first rounded inward (⌈l⌉, ⌊u⌋), so y is whole exactly when x is.
- LINPROG maximises −c·x with the simplex; MILP runs branch and bound over the whole variables' columns.
- Duals: the simplex's row prices are the gain in −c·x per unit a right side rises, so scipy's marginal (∂fun/∂b) is
  their negative. Bound rows are not reported (scipy reports those as `lower`/`upper` marginals, not asked for here).
- Infeasible and unbounded are both `#NUM!`, never a plausible number. The README says how to tell them apart: the
  same call with c set to zeros answers a point exactly when the constraints are feasible.
- Work: each pivot is metered (`src/engine/workMeter.ts`) by the tableau's cells, and the search stops past a fixed
  budget of cell updates, so branch and bound cannot hang a recalculation. A search that stops there is `#NUM!`.
- −0 is answered as 0.

## Tests

- `tests/tools/generate_linprog_reference.py` (scipy 1.18.1, numpy 2.5.2) writes `tests/engine/fixtures/linprog-reference.json`:
  generated programs with a unique optimum (checked in the script: a strictly complementary, nondegenerate basis for
  LINPROG; for MILP an exhaustive enumeration of the whole points in the box agrees with milp at `mip_rel_gap=0` and
  the runner-up is strictly worse), plus infeasible and unbounded ones and hand-written transport, blending and assignment problems.
- Pinned: the objective to 1e-9 (relative to max(1, |fun|)); x to 1e-9 where the optimum is unique; duals to 1e-9 on
  nondegenerate problems; status exactly.
- Argument rules both ways (shapes, blanks, text, errors, bounds forms, integrality values), the work budget (a
  program past it is `#NUM!` and the meter's count stays under the budget), and properties over generated programs with
  a printed seed (`LINPROG_SEED`): x is feasible, the objective equals c·x, and no generated feasible point is better.

## Files

- `src/engine/functions/simplex-math.ts`, `src/engine/functions/branch-and-bound-math.ts` (moved).
- `src/engine/functions/linear-program-math.ts`: bounds to columns, the program, the answer and the duals (pure).
- `src/engine/functions/linear-program-args.ts`: reading c, A, b, bounds and integrality (pure over cells).
- `src/engine/functions/linear-programming.ts`: the handlers and registration.
- `src/engine/functions/minimize.ts`: `boundCell` exported for the bounds argument.
- README: the Mathematical list and a section beside MINIMIZE. SYSTEM_PROMPT is frozen: the sentence goes on #1274.
