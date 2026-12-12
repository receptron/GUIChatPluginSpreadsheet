# ODE.SOLVE (#1596)

`ODE.SOLVE(lambda, t_span, y0, [t_eval], [method], [rtol], [atol])` integrates dy/dt = f(t, y) for a
system given as a LAMBDA of t and the row y, as scipy 1.18.1's `solve_ivp` does with `"RK45"` or
`"DOP853"`.

- `src/engine/functions/runge-kutta-tableaux.ts`: scipy's tableaux, RK45's as scipy writes its fractions
  and DOP853's as the doubles of `dop853_coefficients.py`.
- `src/engine/functions/runge-kutta-math.ts` (pure): one step of either method, its error norm (DOP853's
  blend of the fifth- and third-order estimates) and its dense output (RK45's quartic, DOP853's
  seventh-order interpolant with its three extra stages), as `rk.py` computes them.
- `src/engine/functions/ode-math.ts` (pure): `select_initial_step`, the step-size controller of
  `_step_impl` (safety 0.9, factors 0.2 to 10, a step below ten spacings between doubles fails), and the
  `solve_ivp` loop that answers the requested times from each step's dense output, or each step. The same
  controller makes the same steps, so the values agree with scipy far inside the tolerances. A step size
  that underflows, times outside the span or out of order, and an evaluation budget spent are `#NUM!`.
- `src/engine/functions/ode.ts`: the arguments; the LAMBDA is called through `tableCallee` with t as one
  cell and y as one row, and must answer one number per component (`#VALUE!` otherwise). Stiff methods
  (`"Radau"`, `"BDF"`) are out of scope; the README says so.

Tests: `tests/engine/test_ode.ts`, against `fixtures/ode-reference.json` from
`tests/tools/generate_ode_reference.py`, closed forms (decay, the harmonic oscillator), the argument
rules both ways, the budget, and generated properties with a printed seed.
