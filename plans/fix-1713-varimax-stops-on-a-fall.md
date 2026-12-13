# fix: varimax stops when its bound falls, short of the optimum (#1713)

## Symptom

`tests/engine/test_multivariate.ts` › "rotates by varimax without changing the communalities, and never to a worse criterion" fails for `MULTIVARIATE_SEED=387093`: for one generated loadings matrix the rotated criterion is worse than the unrotated one, by far more than the tolerance.

## Root cause: the engine

`varimax` (src/engine/functions/factor-rotation-math.ts) iterates the SVD step and stops once the bound (the sum of the step's singular values) "grows by less than" a share: `bound < previous × (1 + tolerance)`. The bound is not monotone in this iteration. On the recorded matrix it falls at the second step, the rule reads the fall as convergence, and the iteration stops after one step at a point that is not stationary: its criterion is worse than the start's, while iterating on climbs to the optimum.

Ground truth: statsmodels 0.15.0's `rotate_factors(L, "varimax")` (the rotation the function documents and the fixture checks) reaches the criterion the iteration reaches when it is not stopped early, to round-off.

## Fix

- `hasSettled(previous, bound)`, a pure rule in the same file: settled when the bound changed by less than the tolerance's share of it, in either direction; a fall is a change, not convergence. The first step never settles.
- `varimax` uses it; nothing else changes.

## Tests

- `hasSettled` both ways: a fall beyond the share, a rise beyond it and the first step do not settle; a change within the share in either direction does.
- The recorded matrix: varimax reaches statsmodels' criterion and is no worse than the start.
- The generated property is kept as it is; `MULTIVARIATE_SEED` reruns any seed.

## Verification

- The recorded seed passes; a seed sweep of the generator (printed) finds the old rule ending worse than the start on some seeds and the new one on none.
- The FACTOR.ANALYSIS fixture against statsmodels and scikit-learn still passes.
