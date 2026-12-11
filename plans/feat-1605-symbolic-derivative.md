# DERIV.TEXT and TAYLOR (#1605)

The engine evaluates formulas by rewriting text, so there is no expression tree a handler can walk. Both
functions therefore read the LAMBDA's body (as `parseLambda` gives it) with their own small reader over
`formulaTokens`, limited to the supported set, and refuse everything else with `#VALUE!`.

- `symbolic-expression.ts` (pure): an interned expression DAG — one node per distinct expression — so
  equality is identity, and memoised walks and tree sizes stay linear however much the rules share.
- `symbolic-parse.ts` (pure): Excel's precedence (comparison, `+ -`, `* /`, `^` left to right, unary minus
  tightest). Parameters are variables; references and names are constant leaves kept as written. Nesting
  is capped so a pathological body cannot overflow the stack.
- `symbolic-simplify.ts` (pure): the issue's small rule set — constant folding (only where no digits are
  lost), 0 and 1 identities, signs pulled out of products, numbers to the front, like powers collected.
- `symbolic-derivative.ts` (pure): the textbook rules for every supported function, memoised per node;
  `ABS` → `SIGN(f)*f'`, `IF` branch by branch, `SIGN` and comparisons → 0.
- `symbolic-print.ts` (pure): formula text with only the brackets Excel's precedence needs; a negated
  power is written `-(x^2)`.
- `taylor-series-math.ts` (pure): truncated-series arithmetic by the Taylor-mode AD recurrences;
  `taylor-rules.ts` the per-function rules; `taylor-mode.ts` the memoised walk. Non-analytic points
  (`ABS`/`SIGN` of 0, `LN` of 0, fractional powers of 0, poles, an `IF` or comparison whose sides meet at
  x0) are `#NUM!`.
- `symbolic-calculus.ts`: the handlers. DERIV.TEXT has an order cap and a node budget (`#NUM!` past
  either, or past Excel's longest cell text); TAYLOR takes one parameter and spills a column.

Ground truth: sympy 1.14.0 through `tests/tools/generate_symbolic_reference.py` — `diff` evaluated at
points (the test re-enters DERIV.TEXT's text as a LAMBDA) and `series(...).removeO()` coefficients.
Generated expressions check the two independent methods against each other (printed seed).
