# RLM, QUANTREG and QUANTREG.PREDICT (#1592)

Part of #1583; reopens the quantile-regression decline in #1444 (the user approved reopening it on
2026-12-12).

Today THEILSLOPES and SIEGELSLOPES give robust slopes for one x, and nothing fits a robust line over
several x or a conditional quantile.

## Functions

- `RLM(known_y, known_x, [norm], [tuning], [has_header])`: statsmodels' `RLM(y, add_constant(X), M=norm).fit()`.
  - norm `"huber"` (the default, `HuberT`, t = 1.345) or `"bisquare"` (`TukeyBiweight`, c = 4.685), in any
    case; tuning replaces the norm's constant.
  - Iteratively reweighted least squares from the least-squares fit, the scale the MAD of the residuals about
    0 (`scale.mad(resid, center=0)`) refitted every step, stopping when the deviance Σρ(r / s_wls) moves by at
    most 1e-8 (statsmodels' `conv="dev"`, `tol=1e-8`), at most 50 steps.
  - Spills LOGIT's layout: a header row, each coefficient (the constant first) with its H1 standard error, z,
    two-sided normal p and 95% interval, then `Scale`, `No. Iterations`, `No. Observations`, `Df Residuals`
    and `Df Model` rows.
- `QUANTREG(known_y, known_x, q, [has_header])`: statsmodels' `QuantReg(y, add_constant(X)).fit(q)`, solved
  exactly.
  - statsmodels' own iteratively reweighted least squares (least squares, then each row weighted by 1 / |r|)
    only starts the search. It stops within its coefficient tolerance, and on generated data that left the
    check loss measurably above the linear program's optimum. From the vertex nearest that start, the
    search follows the steepest edge to the point where the loss stops falling (Barrodale and Roberts' step)
    until no edge improves: the exact optimum (`quantile-vertex-math.ts`).
  - Standard errors are statsmodels' defaults evaluated at that optimum: the robust sandwich with the
    Epanechnikov kernel and the Hall-Sheather bandwidth. The observations the optimum interpolates have a
    residual of exactly 0, which statsmodels' rule (`e > 0`) weights as below the fit; statsmodels' own
    iterate leaves them at tiny residuals of either sign, so its errors at its iterate differ from these
    by that choice, by more the further q is from 0.5. t, p and the interval come from Student's t over n − k degrees of freedom.
  - Spills OLS's layout: a header row, each coefficient with std err, t, P>|t| and the interval, then
    `Pseudo R-squared`, `Bandwidth`, `Sparsity`, `No. Observations`, `Df Residuals` and `Df Model`.
- `QUANTREG.PREDICT(known_y, known_x, q, [new_x], [alpha])`: the fitted quantile at each new x with
  statsmodels' `get_prediction(exog).summary_frame(alpha)` columns `mean`, `mean_se`, `mean_ci_lower`,
  `mean_ci_upper`. new_x is read as OLS.PREDICT reads it. The `obs_ci` columns are left out: QuantReg's
  results carry a scale of 1 whatever the data's units, so those intervals do not describe the data.

Both always fit a constant (statsmodels' formula API adds one; the issue's signatures have no const).

## Rows and errors

- known_y and known_x are read as OLS reads them (`regressionData`): a blank or text cell is `#VALUE!`, a
  shape that does not fit is `#REF!`.
- q outside (0, 1), a tuning at or below 0: `#NUM!`. A norm other than the two: `#VALUE!`.
- A design whose columns are collinear (no unique least-squares start): `#NUM!`.
- RLM not settling within its fit cap: `#NUM!` (statsmodels answers the last step). QUANTREG's vertex
  search has a step budget growing with the rows; past it, `#NUM!`. A QUANTREG whose statsmodels iteration
  hits its cap still answers the optimum.
- A statistic with no finite value is `#DIV/0!`: a perfect fit has a scale of 0 (RLM) or a bandwidth of 0
  (QUANTREG), so z or t, p and the intervals divide by 0; with no residual degrees of freedom the same.
  The coefficients are still answered.

## Ground truth

statsmodels 0.15.0 via `uv run`, from `tests/tools/generate_robust_regression_reference.py`, into
`tests/engine/fixtures/robust-regression-reference.json`.

- RLM: coefficients, standard errors, scale and the iteration count.
- QUANTREG: the check loss at the engine's coefficients is pinned to the optimum from scipy's `linprog`
  (HiGHS), and in the test to the simplex in `src/core/solver/simplex.ts`, and it is never above statsmodels'
  own iterate's. Where the optimum is unique (each coefficient's range over the near-optimal set, from two
  more programs per coefficient, is negligible), the coefficients are pinned to it, and the standard
  errors, pseudo R², bandwidth, sparsity and prediction frame to statsmodels' own formulas run at it (the
  tail of `QuantReg.fit` and `QuantRegResults`, given the exact coefficients).

## Tests

- `tests/engine/test_robustRegression.ts`: the reference cases, the argument rules both ways (wrong norm,
  q at 0 and 1, negative tuning, header names, blanks, perfect fit, collinear x, too few rows), and
  generated properties with a printed seed (`ROBUST_REGRESSION_SEED`): coefficients equivariant under
  shifting y by a multiple of x, and the QUANTREG objective within tolerance of the exact LP optimum.
