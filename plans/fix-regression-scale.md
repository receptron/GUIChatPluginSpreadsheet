# Regression and correlation over data far from 1

## Problem

The regression and correlation functions square their data in their sums. Near 1E300 that overflows, near 1E-200 it underflows to 0:

- LINEST's statistics rows are `#NUM!` for y near 1E300;
- `LINEST({1E308,1E308,-5})` is `#NUM!` throughout;
- RSQ and CORREL answer 0 (wrong) for y near 1E307;
- STEYX is `#NUM!` there;
- PEARSON and SLOPE are `#DIV/0!` for data near 1E-200;
- LINEST's slope over x near 1E300 is 0.

## Approach

- `src/engine/functions/pairScale.ts`: data whose largest magnitude is past 2^±450 is multiplied by an even power of two that brings it near 1. Each answer is multiplied back by that power as it scales with y and with x. Multiplying by a power of two is exact, and an even power keeps square roots of squares exact, so the answer is the same calculation without the overflow. Data within the range is not touched.
- Wrapped where defined:
  - CORREL/PEARSON, SLOPE, INTERCEPT and RSQ (`analysis-math.ts`);
  - FORECAST, STEYX, COVARIANCE.P and COVARIANCE.S, and TREND at one x (`regression-math.ts`).
- `src/engine/functions/linestScale.ts`: LINEST, LOGEST, TREND and GROWTH scale y and each x variable by their own power. Each cell of LINEST's table is multiplied back by its own exponent:
  - a coefficient and its standard error by y over its x;
  - the constant, its standard error and the error of y by y;
  - r², F and the degrees of freedom not at all;
  - the sums of squares by y².

  A prediction is made from the fit given back at the data's own scale, with the new x as written (scaling a new x with the data could overflow where the value is finite). FORECAST and TREND at one x do the same with their line's center and slope.

- A sum of squares truly past the largest number (6E600) stays `#NUM!`.

## Verification

- Old against new over generated ordinary calls (data up to 1E100): no answer changes.
- Old against new near the largest number over every registered function: only LINEST changes, from `#NUM!` to its values.
- `tests/engine/test_pairScale.ts`:
  - the rule in both directions;
  - the reported formulas;
  - a generated check that each statistic of data multiplied by 2^k (k past the range) is exactly that of the data, multiplied by 2^k as the statistic scales.
