# Regression summary: OLS, OLS.RESID and VIF (#1085)

## Change

- `OLS(known_y, [known_x], [const], [has_header])`, not an Excel or Sheets name: statsmodels'
  `sm.OLS(y, X).fit()` summary built on LINEST's own fit (`fitRegression` + `linestTable` with
  stats, through `scaledRegression` / `unscaledTable` as LINEST), so coefficients and standard
  errors are LINEST's cell for cell.
  - Header row (`coef`, `std err`, `t`, `P>|t|`, `[0.025`, `0.975]`), then the constant first and
    each x in order; names `x1`, `x2`, … or the first row (first column when known_y is a row)
    with has_header TRUE.
  - t = coef / se, p from `studentUpperTail`, the 95% interval from `studentUpperQuantile`.
  - Summary rows: r² and F (LINEST's), adjusted r² (statsmodels' formula, n − 1 or n over df), F's
    p (`fUpper`), Durbin-Watson of the residuals, observations, residual degrees of freedom.
  - A collinear x left out by LINEST: coefficient and standard error 0, t / p / interval `#N/A`.
    A statistic dividing by 0 (df 0, perfect fit's t, F, Durbin-Watson): `#NUM!`, as LINEST.
  - Arguments read as LINEST reads them (`regressionData`, flags through `asRegressionFailure`).
- `OLS.RESID(known_y, [known_x], [const])`: the residuals laid out as known_y.
- `VIF(known_x)`: per column, SST / SSE of the column regressed on the others with a constant
  (= 1 / (1 − R²)); a column LINEST would leave out after the others is `#DIV/0!`.

## Verification

- `tests/tools/generate_ols_reference.py` (statsmodels, command in its docstring) writes the
  fixture: several regressors, without a constant, a collinear column (fitted by statsmodels
  without it), headers, residuals and VIF.
- `tests/engine/test_ols.ts`: the fixture, argument rules both ways, the pure rules, and generated
  data (printed seed) against an independent normal-equations fit and against LINEST.
