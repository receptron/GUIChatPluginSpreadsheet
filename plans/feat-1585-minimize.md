# MINIMIZE and MINIMIZE.SCALAR on a LAMBDA (#1585)

Formula-level minimisation of a LAMBDA, of one variable or several, checked against scipy 1.18.1
(`minimize_scalar`, `minimize`). MAXIMIZE and MAXIMIZE.SCALAR minimise the negation and answer f itself.

## Steps

1. Move `src/core/solver/nelderMead.ts` to `src/engine/functions/nelder-mead-math.ts` unchanged (a pure
   rename; the Solver's augmented Lagrangian and its tests import it from the engine). Separate commit.
2. Give the moved search an optional projection (scipy's Nelder-Mead clips every point into the bounds).
   Left out, it is the identity: proved by running the old code verbatim beside the new over generated
   objectives and starts, whole results compared; the generator and property stay as a test.
3. Pure rules, each in its own file:
   - `brent-minimize-math.ts`: scipy's `bracket` from (0, 1) and its Brent minimiser (tol relative,
     500 iterations), and `fminbound` for a bounded interval (xatol absolute, 500 evaluations).
   - `bounded-quasi-newton-math.ts`: a projected BFGS search with central-difference gradients (three-point one-sided ones at a bound) and a backtracking
     line search on the projected path; without bounds it is BFGS, with bounds it plays L-BFGS-B's part
     (small problems, so the full inverse Hessian is kept). Converged when the projected gradient is small.
   - `minimize-math.ts`: method choice, bounds checks, the evaluation budget, MAXIMIZE's negation, and Nelder-Mead
     restarted from its answer until a restart finds nothing lower.
4. `minimize.ts`: the handlers and registration. The LAMBDA is called through `tableCallee`, with the
   start's shape for MINIMIZE; a 1×1 array answer counts as its value.

## Rules

- start not numbers: `#VALUE!` (an error cell is that error). Bounds of another shape: `#N/A` (one value
  stands for every coordinate). lower > upper: `#NUM!`. "inf"/"-inf" or ±1E+308 is no bound.
- An error at the start (the first point for the scalar search) is that error. Errors and non-finite
  values during the search count as +∞.
- Not converging within the budget, an unbounded objective, or a non-finite answer: `#NUM!`.
- `"bfgs"` with bounds: `#VALUE!` (scipy ignores the bounds with a warning; answering outside them would
  mislead). `"nelder-mead"` with bounds clips, as scipy does.
- MINIMIZE.SCALAR: no bounds is Brent; both bounds is the bounded method; one alone is `#VALUE!`; an
  infinite bound is `#NUM!`. tolerance defaults to 1.48E-8 for both (tighter than fminbound's 1E-5).
- Spill: MINIMIZE.SCALAR a row of x and f(x); MINIMIZE x, f(x) and the evaluations used, as a column when
  start is a column, else a row.
- Every LAMBDA call is metered and capped, so a costly LAMBDA cannot hang a recalculation.

## Ground truth

`tests/tools/generate_minimize_reference.py` (uv, scipy 1.18.1) writes `fixtures/minimize-reference.json`.
The engine's objective must be no worse than scipy's beyond a stated tolerance and its location within
a stated tolerance, on unimodal fixtures; Brent and fminbound, run at the same tolerance, match closely.
