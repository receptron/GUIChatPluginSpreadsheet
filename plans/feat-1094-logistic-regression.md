# Logistic regression (#1094)

Two functions Excel and Google Sheets do not have, named after OLS (statsmodels' `sm.OLS`):
LOGIT is statsmodels' `sm.Logit`.

## Functions

- `LOGIT(known_y, [known_x], [const], [has_header])`: the summary `sm.Logit(y, X).fit()` gives,
  laid out as OLS lays out its own: a header row (the y name, coef, std err, z, P>|z|, [0.025,
  0.975]), a row per coefficient (const first), then Pseudo R-squ., Log-Likelihood, LL-Null, LLR
  p-value, No. Observations, Df Residuals and Df Model. Arguments are read by OLS's reader
  (`olsData`), so names, blanks and has_header behave as they do for OLS.
- `LOGIT.PREDICT(known_y, [known_x], [new_x], [const])`: the fitted probability of 1 at each new x,
  laid out as TREND lays out its answers (TREND's `newXs` / `predictions`).

## Fit

Newton's method on the log-likelihood (IRLS) from coefficients of 0, as statsmodels' default
`method="newton"`, the step from the inverse information matrix (`inverse` in matrix-math.ts).
An x column of values near the largest or smallest number is divided by a power of two near its
largest (exact) before fitting, and the answers multiplied back. Softplus and the logistic function are written so neither overflows.
Standard errors from the inverse information matrix at the fit; z and its two-sided p and the 95%
interval from the normal distribution; LLR p from chi-square with Df Model degrees of freedom.

## Errors

- known_y not all 0 or 1, or holding only one of them: `#NUM!`.
- Separated data, perfectly or almost (no more observations than coefficients among them):
  `#NUM!` — statsmodels warns and reports runaway coefficients. Newton either does not settle
  within a fixed number of steps, or settles only once probabilities round to 0 or 1, where the
  information matrix is singular: a coefficient whose variance times its own information (its
  variance inflation in the weighted fit) is not positive or passes a bound is not identified.
- Errors in cells, shapes and arguments as OLS / TREND answer them.

## Verification

- `tests/tools/generate_logit_reference.py` (statsmodels) writes
  `tests/engine/fixtures/logit-reference.json`: the issue's example, generated data with several
  regressors, with and without a constant, and predictions; the command is in its docstring.
- `tests/engine/test_logit.ts`: the fixture, the issue's example, separation and quasi-separation,
  non-binary outcomes, blanks/text/errors, argument rules, and generated inputs (printed seed)
  against an independent check: the score (gradient) vanishes at the reported coefficients and
  the standard errors equal the inverse information matrix's (by cofactors), and a single x is
  `#NUM!` exactly when it separates the outcomes.
- Docs: README Statistical list and paragraph, SYSTEM_PROMPT, and the guard in
  tests/engine/test_documentedFunctions.ts.
