# Poisson regression and weighted least squares (#1412)

Part of #1397. Ground truth: statsmodels 0.15.0.

- `POISSON.REG(known_y, [known_x], [const], [has_header], [summary])`: `sm.GLM(y, X, family=Poisson()).fit()`,
  log link. Fitted by iteratively reweighted least squares from statsmodels' starting mean (y + ȳ)/2,
  with LOGIT's stopping rule and its check that every coefficient is identified; counts must be at
  least 0 and not all 0. LOGIT's layout: each coefficient with its standard error, z, p and 95%
  interval from the normal distribution, then the log-likelihood, deviance, Pearson χ², Cox-Snell
  pseudo r², observations and degrees of freedom.
- `WLS(known_y, [known_x], weights, [const], [has_header], [summary])`: `sm.WLS(y, X, weights=w).fit()`
  in OLS's layout. y and each x are multiplied by √w and fitted by LINEST's own least squares, the
  constant column being √w itself (`fitRegression` takes it as an optional argument, 1s by default), so
  a column is judged collinear by its weighted spread; r² and F come from the weighted sums of squares
  about the weighted mean, Durbin-Watson from the whitened residuals, as statsmodels' summary.
- summary FALSE spills only the header and coefficient rows.
- Pure rules in `poisson-math.ts` and `wls-math.ts`; handlers in `poisson-wls.ts`. LOGIT's coefficient
  rows and padded summary are shared from `logit-math.ts` rather than copied.

Decisions:
- The arguments follow OLS and LOGIT (const before has_header), so `POISSON.REG(y, x, TRUE, TRUE)`
  reads as `LOGIT(y, x, TRUE, TRUE)` does; summary is added last.
- Weights are laid out as known_y (#REF! otherwise), numbers (#VALUE!), at least 0, not all 0, and the
  positive ones within 1/ε² of each other (#NUM!: past that the lighter rows fall below double precision
  in the whitened fit, and statsmodels answers wrong coefficients);
  with has_header their first cell is a header too.
- Data where a coefficient runs off to infinity (all counts 0 in a group an x marks, collinear x) is
  #NUM!, as LOGIT answers separation; statsmodels stops IRLS early there and reports huge errors.

Tests: `tests/engine/test_poissonWls.ts` against `fixtures/poisson-wls-reference.json` from
`tests/tools/generate_poisson_wls_reference.py`, the argument rules both ways, and generated properties
with a printed seed (the Poisson score Xᵀ(y − μ) vanishes at the fit; WLS with equal weights is OLS;
WLS equals OLS over rows repeated as many times as an integer weight says).
SYSTEM_PROMPT is frozen: the sentence goes on #1274.
