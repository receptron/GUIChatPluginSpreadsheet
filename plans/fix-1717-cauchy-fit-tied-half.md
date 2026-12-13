# fix: DIST.FIT cauchy is #NUM! when half or more of the sample is tied (#1717)

## Symptom

`DIST.FIT({11.4; 1.2; 11.4}, "cauchy")` answers loc 11.4 with a near-zero scale and a positive loglik; shrinking the scale raises the likelihood further. The generated property in `tests/engine/test_distFit.ts` ("land each fit on a maximum of the likelihood") fails whenever a cauchy sample draws such ties (`DIST_FIT_SEED=5`, `DIST_FIT_SEED=733537`).

## Cause

With k values tied at loc, the Cauchy log-likelihood behaves as `(n − 2k)·log s` plus a constant as the scale s → 0 at that loc. More than half tied: it grows without bound. Exactly half tied: it falls as s grows, so its supremum is the limit at s → 0, never attained (Copas 1975: the maximum exists, and is unique, when no value holds n/2 or more of the sample; two values in equal shares are the exception, with a circle of maxima). Either way there is no maximum, and the climb stops wherever its tolerance stops it. scipy 1.18.1 does the same, ending at a scale near 0.

## Rule

- Free loc: no maximum when some value occurs at least n/2 times, unless the sample is exactly two distinct values in equal shares (two values, or [0, 0, 1, 1]). There the likelihood peaks on a circle of maxima through (midpoint, half the gap), as scipy finds, and the fit stands.
- Loc held: no maximum when at least n/2 of the values equal loc (the held fit already answered null for over half, through its bracket; exactly half answered a near-zero scale).
- Both answer null, which DIST.FIT reports as `#NUM!`, as documented ("a fit that … has no maximum is #NUM!").

## Why not t's `SPIKE_SHARE`

t's rule (a climb ending at a scale below `SPIKE_SHARE` of the smallest gap is a spike) catches the over-half case but not exactly half: there the climb stalls at a scale above that share (measured on [1, 1, 3, 7] and [2, 2, 2, 5, 9, 14]). For the Cauchy the condition is exact and known from the data, so the fit tests it before climbing; t keeps its rule, since t's spike exists for every sample.

## The property's tolerance

Sweeping the property's own random stream turned up a second, unrelated failure. Two-value cauchy samples whose gap is near 1/π have a fitted loglik, −2·log(π·gap), near 0. Each log-density term is then near 0 too and carries an absolute ulp, so a nudge "rises" by round-off above the purely relative bound, 1e-12·|loglik|. The bound gains a floor of 1e-12 per term: `1e-12·(|loglik| + n)`. That stays far below the first-order rise a nudge makes off a real maximum, and with the tie rule disabled the issue's seeds still fail.

## Tests

- The rule both ways: over half and exactly half tied answer null, free and held; fewer than half tied, two values in equal shares (free), and loc held off the tie still fit; two values in equal shares with loc held on one are null.
- The issue's sample is `#NUM!` through `fitDistribution`.
- The generated property reruns any seed with `DIST_FIT_SEED`.
