# fix: varimax answers #NUM! on a slow climb that has reached the optimum (#1720)

## Symptom

`tests/engine/test_multivariate.ts` › "rotates by varimax without changing the communalities, and never to a worse
criterion" fails for `MULTIVARIATE_SEED=4974`: `varimax` answers `#NUM!` for a loadings matrix that has an optimum.
FACTOR.ANALYSIS goes through `varimax`, so it answers `#NUM!` on such loadings too.

## Root cause

`varimax` (src/engine/functions/factor-rotation-math.ts) runs scikit-learn's SVD iteration and answers only when the
bound (the sum of the step's singular values) settles, by `hasSettled` (#1721): it moved by less than
`VARIMAX_TOLERANCE` of itself. On this matrix the two largest singular values of the gradient are close and the
climb is linear with a ratio near 1, so the bound's relative change is still above the tolerance at
`MAX_VARIMAX_ITERATIONS`, and the cap answers `#NUM!`. The iteration is not failing: at the cap it is already a
stationary point, its projected gradient small and its criterion at the optimum to far within FACTOR.ANALYSIS's
fixture tolerance. Run on, it settles by the bound rule a few hundred steps later. The defect is the cap's verdict,
which judges convergence by the bound's change alone.

## Ground truth: statsmodels 0.15.0 `rotate_factors(L, "varimax")`

It runs GPA (gradient projection), stops when the Frobenius norm of the projected gradient
Gp = G − T·sym(TᵀG) falls below `tol` (default 1e-5), and at `max_tries` (default 501) returns what it reached,
with no error. On the recorded matrix it stops by its tolerance, at an objective slightly short of the optimum
that a tight tolerance reaches; the engine's rotation at its cap is closer to that optimum than statsmodels' default
answer.

## Fix

- `projectedGradientNorm(loadings, rotation)`, pure, in the same file: statsmodels' ‖Gp‖_F for the varimax
  criterion at A·T.
- `varimax`: when the bound settles, nothing changes. When the cap is reached without settling, the rotation is
  answered if it is stationary by statsmodels' own criterion (‖Gp‖_F below its default tol); otherwise, and when a
  step fails, `#NUM!` as before. Every answer that settles before the cap is unchanged, so the FACTOR.ANALYSIS
  fixture agreement cannot move.
- Rejected: stopping on the projected gradient alone (statsmodels' tol is looser than the bound rule, so every
  answer would move away from the optimum); a higher cap alone (a slower climb would need a higher one again).

## Tests

- `projectedGradientNorm` both ways: zero at a rotation the iteration settled at, large at the identity on
  unrotated loadings, invariant to the factors' order; abnormal input (no factors, one factor).
- The recorded matrix: varimax answers, with communalities kept, a criterion no worse than the start, and
  statsmodels' tight-tolerance objective to the fixture tolerance.
- The generated property is kept; `MULTIVARIATE_SEED` reruns any seed.

## Verification

- A seed sweep of the property's generator, run before and after (seed range printed): `#NUM!` rotations before,
  none after.
- The FACTOR.ANALYSIS fixture against statsmodels and scikit-learn still passes.
- docs/functions.md says what FACTOR.ANALYSIS answers when the varimax climb is slow.
