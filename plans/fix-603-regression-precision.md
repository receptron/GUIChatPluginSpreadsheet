# fix: regression and variance keep their digits far from 0 (#603)

## Cause

SLOPE, INTERCEPT, CORREL/PEARSON, RSQ, STEYX, FORECAST(.LINEAR), TREND, COVARIANCE.P/.S, DEVSQ, VAR.P/STDEV.P and VAR.S/STDEV.S sum squares or products of deviations from a mean that is rounded to a double. For x far from 0 against its spread, that rounding is a part of every deviation, and it adds n·δ² to each sum of squares (and a matching term to each sum of products). FORECAST and TREND also measure each new x from the rounded mean, so the answer is off by slope·δ.

## Change

- `correctedSumOfProducts(left, right)` in `centredDeviations.ts` takes the deviations about the rounded means and returns Σd·e − (Σd·Σe)/n. This is Chan, Golub and LeVeque's corrected two-pass. `correctedSumOfSquares` is the same, clamped at 0.
  - For data near 0 against its spread, the correction is below the sum's last digit, so the answer is bit-identical to before.
- `sumOfSquaredDeviations`, `sumOfCrossDeviations`, STEYX's residual sum and VAR.S's sum all use it.
- A least-squares `Line` carries `xCenterRemainder`, the true mean of x less the rounded one. `valueOnLine` subtracts it from each distance, and `pairScaledLine` scales it with x.

## Verification

1. Differential run of the old code (a snapshot) against the new.
   - Over generated pairs: small integers, decimals, offsets, fractional offsets, wide exponents, values near the largest double, nearly constant and constant data.
   - Each answer is compared with exact `fractions.Fraction` arithmetic.
2. Excel's recorded answers (formulon's Mac 365 oracle) for these functions: every one answers the same as before.
3. Permanent tests (`tests/engine/test_correctedSums.ts`):
   - the issue's case, and a FORECAST/TREND case near 1E15, against exact values;
   - a generated property: SLOPE, COVARIANCE.S and VAR.S over whole numbers far from 0 stay within a few roundings of their BigInt-exact values, which the old code misses by many orders;
   - a generated property: DEVSQ near 0 equals the plain two-pass sum bit for bit.
