# Distribution last digits: BETA.INV near 1, F.DIST density with a huge second df (#749)

Part of #680 (census row 5), the precision half of #749. The domain half is a separate PR.

## Problem

- `BETA.INV(p, α, β)` with p close to 1 inverts the lower cumulative, which near 1 has already lost the
  digits of its upper tail; the answer drifts from the true quantile.
- `F.DIST(x, d1, d2, FALSE)` with a very large d2 computed `d2·ln d2 − (d1 + d2)·ln(d1·x + d2)`, two huge
  terms that cancel; the density lost digits (census: `F.DIST(0.83857431,2,1e8,FALSE)`).

## Reference

mpmath at 50 digits, never Excel's own answer. Where Excel is further from mpmath than the engine, the
engine is kept and the case recorded as not a defect (`betainv_roundtrip`: Excel's BETA.DIST is one ulp
high, so its BETA.INV of that answer is not the true inverse).

## Change

- `betaQuantile`: above the median, invert the upper tail (`regularizedBetaFromLogs` with the
  arguments mirrored) against `1 − p`, which is exact there.
- `fDensity`: through the beta density of `d1·x / (d1·x + d2)`, which already handles large shapes,
  times the Jacobian `d1·d2 / (d1·x + d2)²`.

## Verification

- A grid of parameters against mpmath, old vs new: count of better / worse cases per function, the
  worse ones bounded and named in the PR.
- The reference generator (`tests/tools/generate_distribution_families_reference.py`) gains huge-d2
  densities and BETA.INV near p = 1; the new fixture rows fail on old numerics and pass on new.
- A generated property: BETA.INV near p = 1 leaves the upper tail it was asked for, wherever a double
  can hold `1 − x`; fails on old, passes on new.
