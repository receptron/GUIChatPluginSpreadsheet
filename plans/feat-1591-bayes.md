# feat: Bayesian conjugate updates and A/B test probabilities (#1591)

Part of #1583.

## Goal

`BAYES.BINOMIAL`, `BAYES.POISSON`, `BAYES.NORMAL` and `BAYES.ABTEST`: conjugate posteriors with
equal-tailed credible intervals, and the posterior probability that arm B beats arm A. Not Excel
functions; checked against scipy.stats beta, gamma and t, and `scipy.integrate.quad` (scipy 1.18.1).

## Steps

1. Pure rules, each in its own file:
   - `conjugate-posterior-math.ts`: the beta, gamma and normal-inverse-gamma updates and their
     credible intervals, through the existing beta, gamma and Student t quantiles.
   - `ab-test-math.ts`: P(B > A) by the exact finite sum when a shape is whole (up to a cap), else by
     the existing Gauss–Kronrod quadrature; the expected loss of choosing B, E[max(pA − pB, 0)], by
     quadrature; and the lift pB/pA − 1's equal-tailed interval, inverting its exact distribution
     function (a quadrature) rather than by Monte Carlo, so it needs no seed.
2. `bayes.ts`: handlers and registration. Each spills a row.
3. Errors: successes above trials, a negative or non-whole count, a prior parameter given as 0 or
   less, and a level outside (0, 1) are `#NUM!`.
4. Ground truth: `tests/tools/generate_bayes_reference.py` (uv; numpy, scipy pinned) writes
   `tests/engine/fixtures/bayes-reference.json`; `tests/engine/test_bayes.ts` compares, plus argument
   rules and seeded properties (the exact sum against quadrature, P(B > A) + P(A > B) = 1, intervals
   holding the mean, the lift interval against the beta quantiles' bounds).
5. README: the function lists and a short section.

## Decisions

- Priors left out: Beta(1, 1); Gamma(1, 0), the flat prior on a rate (the Poisson analogue of the
  uniform prior); for the normal, the reference prior (κ0 = 0, α0 = −½, β0 = 0), whose credible
  interval for the mean is the classical t interval. A prior given must be positive.
- `BAYES.ABTEST` takes an optional `level` after `part` for the lift interval (0.95 by default).
