# OLS.INFLUENCE: leverage, studentized residuals, Cook's distance, DFFITS (#1485)

Part of #1480. Not an Excel or Google Sheets function.

## Function

`OLS.INFLUENCE(known_y, [known_x], [const])`, as statsmodels'
`OLSInfluence(OLS(y, X).fit()).summary_frame()` without its dfbetas columns:

- a header row `cooks_d, standard_resid, hat_diag, dffits_internal, student_resid, dffits`
  (summary_frame's order), then one row per observation in data order;
- known_y, known_x and const read by OLS's reader (`olsData`), so shapes, cells and collinear x
  behave as OLS (a collinear x is left out of the fit and of the parameter count).

## Rules (pure, `ols-influence-math.ts`)

- Leverage h from LINEST's own orthogonalisation, the function HC2/HC3 already use
  (`leverages` in robust-covariance-math.ts, exported), over the scaled design; residuals from
  `fitRegression` over the same scaled data. Every answer is scale free, so none is scaled back.
- s² = Σe²/df; standard_resid r = e / (s√(1 − h)); Cook's d = r²h / (p(1 − h)), p the coefficients
  fitted; dffits_internal = r√(h / (1 − h)).
- Leave-one-out s₍ᵢ₎² = (Σe² − e²/(1 − h)) / (df − 1); student_resid t = e / (s₍ᵢ₎√(1 − h));
  dffits = t√(h / (1 − h)).
- A leverage of 1 (to rounding), no residual degrees of freedom (or none left without the
  observation), or a perfect fit: `#NUM!` where the value divides by 0, cell by cell.

## Verification

- `tests/tools/generate_ols_influence_reference.py` (statsmodels 0.15.0) writes
  `tests/engine/fixtures/ols-influence-reference.json`: the issue's sample, generated data with one
  to three x, without a constant, a collinear x, a row-wise known_y.
- `tests/engine/test_olsInfluence.ts`: the fixture, the issue's figures, argument errors, and
  generated properties with a printed seed, checked by refitting without each observation (TREND
  and LINEST): Cook's distance is the fitted values' squared shift over p·s², and student_resid is
  the residual over the refit's standard error of y times √(1 − h).
