# fix: varimax answers #NUM! on a slow climb (#1720)

## Symptom

`tests/engine/test_multivariate.ts` › "rotates by varimax without changing the communalities, and never to a worse
criterion" fails for `MULTIVARIATE_SEED=4974`: `varimax` answers `#NUM!` for a loadings matrix that has an optimum.
FACTOR.ANALYSIS goes through `varimax`, so it answers `#NUM!` on such loadings too.

## Root cause

`varimax` (src/engine/functions/factor-rotation-math.ts) runs scikit-learn's SVD iteration and answers only when the
bound (the sum of the step's singular values) settles, by `hasSettled` (#1721). When the two largest singular values of
the gradient are close, the climb is linear with a ratio near 1, and the bound has not settled by
`MAX_VARIMAX_ITERATIONS`, so the limit answers `#NUM!`. Run on, every such climb settles, and where it settles is
statsmodels' optimum. The limit was too low for slow climbs; the stopping rule itself is right.

## Ground truth: statsmodels 0.15.0 `rotate_factors(L, "varimax")`

It runs GPA (gradient projection), stops when the Frobenius norm of the projected gradient
Gp = G − T·sym(TᵀG) falls below `tol` (default 1e-5), and at `max_tries` (default 501) returns what it reached, with
no error. On the slow matrices that default is not the optimum:

- on some it stops at its own `max_tries`, short of the optimum;
- on others its tolerance is met near a saddle (the gradient is small there too), and it stops short of the optimum.

Run with a tight `tol`, GPA reaches the same objective as the engine's settled iteration.

## Fix

Raise `MAX_VARIMAX_ITERATIONS` so slow climbs settle; nothing else changes.

Rejected, with evidence from the sweep:

- Answering at the limit when the rotation is stationary by statsmodels' rule. Some climbs pause at a saddle with the
  projected gradient below statsmodels' tol at the limit, and settle far lower later; that rule would answer the saddle.
- Stopping on the projected gradient alone: the same saddles, and every answer would move away from the optimum.

Every answer that settled before the old limit is unchanged; only answers that were `#NUM!` change.

## Tests

- Three recorded slow matrices, each pinned to statsmodels' tight optimum, with the communalities kept:
  - a linear climb close to the optimum at the old limit;
  - a climb paused at a saddle at the old limit;
  - a matrix where statsmodels' default stops at its own `max_tries`.
- The generated property is kept; `MULTIVARIATE_SEED` reruns any seed.

## Verification

- A seed sweep of the property's generator over the same seed range before and after: `#NUM!` rotations before,
  none after.
- An old-versus-new differential over generated loadings, of varimax and promax: identical wherever the old answered.
- The FACTOR.ANALYSIS fixture against statsmodels and scikit-learn still passes.
- docs/functions.md says varimax iterates to the settled optimum.
