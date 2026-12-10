# GLM: binomial with trials, Gamma, negative binomial (#1491)

Part of #1480. Not an Excel or Google Sheets function.

## Function

`GLM(known_y, [known_x], [family], [link], [const], [has_header], [summary], [trials_or_alpha])`,
as statsmodels' `sm.GLM(y, X, family=…).fit()`, in POISSON.REG's layout (z table, then
Log-Likelihood, Deviance, Pearson chi2, Pseudo R-squ. (CS), No. Observations, Df Residuals,
Df Model) plus a Scale row.

- family: `"gaussian"` (default), `"binomial"`, `"poisson"`, `"gamma"`, `"negativebinomial"`.
- link: `"identity"`, `"log"`, `"inverse"`, `"logit"`, `"probit"`, `"cloglog"`; left out, the
  family's default (statsmodels'); a link the family does not take (outside statsmodels' usual
  set for it) is `#VALUE!`.
- last argument: the binomial's trials (laid out as known_y, or one number for every row; y the
  successes, as statsmodels' `(successes, failures)` endog), or the negative binomial's alpha
  (statsmodels' default 1). Any other family given one: `#VALUE!`.
- known_y, known_x, const and has_header as POISSON.REG reads them.

## Rules (pure)

- `glm-links.ts`: g, g⁻¹, g′ for each link.
- `glm-families.ts`: variance, valid outcomes and means, statsmodels' starting means, unit
  deviance and log-likelihood (statsmodels' `loglike_obs`), and whether the scale is estimated.
- `glm-math.ts`: IRLS (working response η + (y − μ)g′, weights w/(V g′²)), stopped as LOGIT and
  POISSON.REG stop. A move that turns back on the one before without shrinking to half of it, or
  that leaves the family's means, is halved: Fisher scoring alone can swing around the maximum
  for a non-canonical link (statsmodels reports such fits as not converged). Covariance
  scale·(XᵀWX)⁻¹ at the fit; scale Pearson χ²/df for Gaussian and Gamma, 1 otherwise. The
  Gaussian identity log-likelihood takes deviance/n as statsmodels' llf does; the null
  log-likelihood takes the fitted scale.
- Shares the Poisson code's XᵀWX helpers and LOGIT's design scaling and z summary.

## Errors

- Outcomes outside the family (Gamma y ≤ 0, counts below 0 or all 0, binomial shares outside
  [0, 1] or trials not above 0), alpha not above 0: `#NUM!`.
- IRLS that does not settle, a maximum on the edge of the family's means (a mean of 0 under the
  identity link), a coefficient not identified: `#NUM!`.

## Verification

- `tests/tools/generate_glm_reference.py` (statsmodels 0.15.0) writes
  `tests/engine/fixtures/glm-reference.json`: every family with each of its links, trials as a
  range and as a number, 0/1 and proportion binomials, alpha, no constant, headers, summary FALSE.
- `tests/engine/test_glm.ts`: the fixture, the issue's figures, argument errors both ways, and
  generated properties with a printed seed: Poisson equals POISSON.REG, Gaussian identity equals
  OLS's coefficients and errors, grouped binomial equals its 0/1 expansion, the score vanishes.
