# Regression diagnostics: robust standard errors, Breusch-Pagan, Ljung-Box (#1406)

Part of #1397. Ground truth: statsmodels 0.15.0.

- `OLS(known_y, [known_x], [const], [has_header], [cov_type])`: cov_type `"nonrobust"` (the default,
  the layout and every value unchanged), `"HC0"`, `"HC1"`, `"HC2"` or `"HC3"`, in any case, as
  `fit().get_robustcov_results(cov_type)`: the standard errors come from the sandwich
  (XᵀX)⁻¹Xᵀ diag(ωᵢ) X(XᵀX)⁻¹, t, p and the interval from them with Student's t, and F becomes the
  Wald test that every coefficient but the constant is 0, as statsmodels' `fvalue` for a robust fit.
- `src/engine/functions/robust-covariance-math.ts` (pure): the sandwich from LINEST's own
  orthogonalisation (design = basis·R, so (XᵀX)⁻¹ = R⁻¹D⁻¹R⁻ᵀ and the leverages are the squared basis
  rows over D), so no second least-squares route is added. `orthogonalise` and `unitUpperInverse` in
  linest-math.ts are exported for it. Worked on the scaled data OLS already fits, then scaled back
  with LINEST's table.
- `BREUSCHPAGAN.TEST(known_y, [known_x], [robust])`: y fitted on a constant and x, then
  `het_breuschpagan(resid, add_constant(x), robust)`: LM, its χ² p, F and its p, labelled rows.
- `LJUNGBOX.TEST(values, [lags], [model_df])`: `acorr_ljungbox(values, lags, model_df=…)`, one row per
  lag 1..lags under a header (lag, lb_stat, lb_pvalue); lags left out is min(n // 5, 10).
- Pure rules in `regression-diagnostics-math.ts` and `ljung-box-math.ts`, handlers in
  `regression-diagnostics.ts`.

Decisions:
- A collinear x (left out as LINEST leaves it) counts once for the χ² degrees of freedom of
  Breusch-Pagan's LM (the rank, as its F), where statsmodels counts the columns of `exog_het`.
- No residual degrees of freedom keeps OLS's #NUM! answers for every cov_type; a leverage of 1 (to
  rounding) leaves HC2 and HC3 without a value (#NUM!), as statsmodels' 0/0.
- A p with no degrees of freedom (lag ≤ model_df) is #NUM!, statsmodels' NaN.

Tests: `tests/engine/test_regressionDiagnostics.ts` against `fixtures/regression-diagnostics-reference.json`
from `tests/tools/generate_regression_diagnostics_reference.py`, the argument rules both ways, and
generated properties with a printed seed (HC0 equals the textbook sandwich by normal equations; HC1 is
HC0 times n/df; nonrobust is the old OLS answer cell for cell).
SYSTEM_PROMPT is frozen: the sentence goes on #1274.
