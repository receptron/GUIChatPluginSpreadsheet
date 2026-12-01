# The incomplete beta with a tiny second shape (#360)

## Problem

When the second shape b is tiny and x is near 1, `I_x(a, b)` is small, and `regularizedBetaFromLogs` found it as `1 − front · CF(1 − x; b, a) / b`. That subtraction of two numbers near 1 leaves only rounding: `=BETA.DIST(0.9999999999999999,1,1E-300,TRUE)` was negative, and `=BETA.DIST(0.9,1,1E-12,TRUE)` was off in the third digit.

## Fix

`src/engine/functions/tinyShapeBeta.ts` (pure):

- `tinyShapeTail` expands `ln I_y(b, a)` in b to second order and answers `−expm1` of it, so nothing cancels. This is TOMS 708's `apser` with one more order.
- It needs ψ and ψ′, so `digamma` and `trigamma` are added, each by recurrence and then the asymptotic series.
- It is used where the cancelling branch would run and `a·y ≤ 1`, while b times the expansion's size stays within a reach. Past the reach, the usual evaluation is the more accurate. The reach was chosen by measuring both against mpmath.

## Not changed

- The large-shape branch (`betaPowerSeries`) still subtracts from 1 for a tiny b with `a·y` between 1 and its reach. That is #349's territory (large shapes).
- The small-x side (TOMS `fpser`) did not need a change: the continued fraction there does not cancel. The tests check it.

## Tests

`tests/engine/test_tinyShapeBeta.ts`:

- ψ and ψ′, and the issue's rows, against mpmath at 50 digits;
- a generated check against the closed forms for a = 1 and a = 2.
