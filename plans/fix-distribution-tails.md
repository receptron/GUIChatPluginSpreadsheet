# Distribution tails near the largest number answer their finite value (#410, second part)

## Problem

Near the largest number, the normal distribution's z² overflowed, the incomplete gamma function was asked for Q(½, ∞), and the answer was NaN. Since #411 that is `#NUM!`, though the probability is 0 or 1: `=NORMSDIST(1E308)` is 1 and `=GAUSS(1E308)` is 0.5. The t distribution with a df near the largest number met the same in the incomplete beta's continued fraction, which already lost digits for a large df. Z.TEST's mean and variance overflowed.

## Approach

- `special-functions.ts`: `regularizedGammaUpper(a, ∞)` is 0 and `regularizedGammaLower(a, ∞)` is 1, their exact limits. This covers NORM.S.DIST, NORMSDIST, NORM.DIST, NORMDIST, GAUSS and the normal tails used elsewhere.
- `distribution-math.ts`: from df 1E8 up, the t tail is Abramowitz & Stegun 26.7.8, the normal approximation R's `pt` uses for a large df. The incomplete beta's continued fraction loses digits as df grows (already on main, `T.DIST(-7.9,6E283)` was 8.6E-5 where the answer is 1.4E-15) and overflows to NaN near the largest number. Measured against the t tail's asymptotic expansion, the approximation is the more accurate one from 1E8 up. Below 1E8 nothing changes.
- `hypothesis-tests-math.ts`: Z.TEST does not change when its values, x and sigma are all scaled. When its mean, variance or distance from x overflows, it is calculated over all of them divided by their largest magnitude.
- An underflowed beta prefactor is not taken as 0 (tried and reverted): with huge equal shapes, `BETA.DIST(0.5,1E200,1E200)` cancels to 0 where the answer is 0.5.

## Verification

- Old against new over ordinary distribution calls: no answer changes.
- Old against new near the largest number, over every registered function: each change is `#NUM!` becoming the limit, or Z.TEST's probability.
- `tests/engine/test_distributionTails.ts`:
  - the reported formulas, and what stays an error;
  - a generated check of the limits for z and t from moderate to the largest;
  - a generated check that Z.TEST does not change with scale.
