# BINOM.TEST and PROPORTION.CI (#1401)

The exact binomial test and a binomial proportion's confidence interval, for conversion and defect
rates from small samples where the normal approximation (MARGINOFERROR, PROPORTIONS.ZTEST) is wrong.

- `src/engine/functions/binomial-test-math.ts` (pure): `binomialTest(k, n, p, alternative)` —
  scipy.stats.binomtest's p value. "less" is P(X ≤ k), "greater" P(X ≥ k); "two-sided" sums the
  probabilities no larger than the observed one (scipy's relative tolerance), found by scipy's binary
  search on the far side of the mode, capped at 1.
- `src/engine/functions/proportion-interval-math.ts` (pure): `proportionInterval(count, nobs, alpha, method)`
  — statsmodels' proportion_confint, two-sided: "wilson" (the default here), "beta" (Clopper-Pearson,
  0 and 1 at k = 0 and k = n), "agresti_coull", "jeffreys", "normal"; wilson, agresti_coull and normal
  clipped to [0, 1] as statsmodels clips them.
- `src/engine/functions/proportion-inference.ts`: the handlers. BINOM.TEST(successes, trials, [p], [alternative])
  answers one number and lifts over arrays as BINOM.DIST does; PROPORTION.CI(successes, trials, [alpha], [method])
  spills lower and upper in a row.
- `distribution-families-math.ts` gains the binomial upper tail and the beta upper-tail quantile
  (scipy's `binom.sf` and `beta.isf`), so neither tail is taken as 1 minus the other.

Domain: counts truncated as BINOM.DIST truncates them (scipy answers NaN for a count that is not whole);
a count below 0 or past its trials, p outside [0, 1], no trials in BINOM.TEST, or alpha outside (0, 1)
is `#NUM!`; PROPORTION.CI with no trials is `#DIV/0!`.

Tests: `tests/engine/test_proportionInference.ts` against `tests/engine/fixtures/proportion-inference-reference.json`,
written by `tests/tools/generate_proportion_inference_reference.py` (scipy 1.18.1, statsmodels 0.15.0)
over generated (k, n, p) including k = 0 and k = n; the issue's examples; the argument errors; and
generated properties with a printed seed (the three p values agree with BINOM.DIST's tails, the
interval holds the observed proportion and narrows as alpha grows).
