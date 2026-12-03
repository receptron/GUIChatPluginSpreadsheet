# Fix: a correlation of data near 2^-450 underflows (#532)

## Problem

`tests/engine/test_pairScale.ts` failed in CI with seed 820636: `RSQ` of `{0.5,0,8}` and `{-1,0,13}`, both
scaled by 2^-453, is `#DIV/0!`, where the unscaled data gives about 0.9857. The seed fails on main.

## Cause

`pairScale.ts` scales data past 2^±SAFE_EXPONENT near 1 before a regression or a correlation, and leaves
data within it alone. The bound was set so that a sum of squares stays a normal number. A correlation
(CORREL, PEARSON, RSQ) multiplies two sums of squares, so data near 2^-450 on both sides gives a product near
2^-1800, which underflows to 0: the denominator is 0 and the answer `#DIV/0!` (or 0 for mixed scales). The
generated test drew exponents only past 452, so it met this band only at its edge.

## Fix

Two layers, because there are two ways the two sums get small:

- **Small data** (near 2^-450): `SAFE_EXPONENT` becomes the bound for a product of two sums of squares, so
  data past it is scaled near 1 by an exact power of two and keeps the exact path (the generated property
  holds answers identical under scaling).
- **Nearly constant data**: its sums are far below its magnitude, which no scaling by magnitude lifts.
  `rootOfProduct` (analysis-math.ts) takes the root of the product while that product is a normal number,
  as before, else the product of the roots, so the correlation keeps its value within a few roundings.
- The test's generator draws exponents from below the bound as well as past it, `scaleExponent`'s tests
  follow the new bound, and the failing seed's data and a nearly constant case are fixed cases.

## Verification

- Counted with the property's generator widened to the old band: failures on main, none on the branch.
- Differential main vs branch over data spread across the band, every pair statistic: every changed answer
  was wrong on main (not the unscaled answer) and is the unscaled answer on the branch.
- With the old bound put back, or the fallback taken out, the new tests fail.
