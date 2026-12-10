# OLS.PREDICT: confidence and prediction intervals at new x (#1482)

Part of #1480. Not an Excel or Google Sheets function; the counterpart of LOGIT.PREDICT for OLS.

## Function

`OLS.PREDICT(known_y, [known_x], [new_x], [alpha], [const])`, as statsmodels'
`OLS(y, X).fit().get_prediction(exog).summary_frame(alpha)`:

- a header row `mean, mean_se, mean_ci_lower, mean_ci_upper, obs_ci_lower, obs_ci_upper`, then one
  row per new x point;
- new x points are read as TREND reads new_x (`newXs` / `predictions` in linest.ts): one variable,
  each cell in reading order; several, one row of new_x per point (known_y a column) or one column
  (known_y a row); known_x when new_x is left out;
- alpha 0.05 when left out; anything not strictly between 0 and 1 is `#NUM!`;
- known_y, known_x and const read by OLS's reader (`olsData`), so shapes, cells and collinear x
  behave as OLS.

## Rules (pure, `ols-prediction-math.ts`)

- The fit is LINEST's (`fitRegression` over `scaledRegression`), the mean is TREND's value at x.
- x̃ᵀ(XᵀX)⁻¹x̃ from LINEST's own orthogonalisation (design = basis·R): the sum over the basis of
  (R⁻ᵀx̃)ⱼ² / Dⱼ, over the kept design columns only (a collinear x is left out as LINEST leaves it).
- mean_se = s·√q; obs se = s·√(1 + q); intervals mean ± t(1 − alpha/2, df)·se.
- No residual degrees of freedom: the mean, then `#NUM!` for the rest. A value that overflows: `#NUM!`.
- Robust covariance is not offered (statsmodels' summary_frame of a robust fit mixes robust mean_se
  with the nonrobust residual variance for obs_ci); left for a later issue if asked.

## Verification

- `tests/tools/generate_ols_predict_reference.py` (statsmodels 0.15.0) writes
  `tests/engine/fixtures/ols-predict-reference.json`: the issue's sample, generated data with one to
  three x, without a constant, a collinear x, other alphas, a row-wise known_y.
- `tests/engine/test_olsPredict.ts`: the fixture, the issue's figures, argument errors both ways,
  and generated properties with a printed seed: mean equals TREND, the observation interval
  contains the mean interval, and at known_x the mean_se² sum to s²·(kept columns).
