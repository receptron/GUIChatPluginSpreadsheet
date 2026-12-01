# The incomplete gamma and beta for large shapes (#349)

## Problem

Once a shape is large, the cumulative distributions built on the incomplete gamma and beta lose their answer near the mean, with no error. `=BINOM.DIST(5E11,1E12,0.5,TRUE)` was negative and `=GAMMA.DIST(1E12,1E12,1,TRUE)` near 0 where the answer is just above one half. There are two causes:

- The front factor `exp(a ln x + b ln(1 − x) − ln B(a, b))` subtracts numbers of size `a`.
- The series and continued fractions need on the order of √a terms near the mean.

## Fix

Temme's uniform asymptotic expansions, ported from the two references that use them:

- **Gamma** (`largeShapeGamma.ts`): R's `ppois_asymp`. It is the normal tail at the signed root of `2k(d − ln(1 + d))` plus a correction in powers of 1/k. It is used in R's region: x ≥ 1 and fairly near a (`isNearMean`). Elsewhere the series and continued fraction were already accurate.
- **Beta** (`largeShapeBeta.ts`): TOMS 708's `basym`. It is used in TOMS's region: both shapes above 100, and λ within a small fraction of the smaller shape. Past the mean, it is taken for `I_y(b, a)`.
- **Helpers:**
  - `log1pmx.ts`: `ln(1 + x) − x` without cancellation.
  - `exactLambda.ts`: λ = a − (a + b)x with error-free products. Near the mean the rounded product would be most of λ.
  - `scaledErfc` in `special-functions.ts`: `e^(z²) erfc(z)` without erfc's underflow.
- **F distribution:** `fBetaLogs` now writes its beta variable's logs as `−log1p`. As a difference of two large logs, x was already off in its last digits, and the expansion magnifies that.

## Verification

- 40-digit quadratures (mpmath) for shapes up to 1e13, and mpmath's own functions for moderate shapes. Main and the branch are compared on both sets.
- Tests in `tests/engine/test_largeShapes.ts`:
  - the issue's formulas;
  - P + Q = 1 and the beta's symmetry over generated large shapes;
  - no jump where the gamma's region changes.
