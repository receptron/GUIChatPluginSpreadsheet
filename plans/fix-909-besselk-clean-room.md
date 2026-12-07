# fix #909: an independent large-x K0/K1 for BESSELK

Part of #680.

## Problem

BESSELK takes e^x K0(x) and e^x K1(x) for x above the series range from a continued fraction that
follows Numerical Recipes' `bessik` step for step. That code's licence does not permit
redistribution, so the routine has to be replaced, not credited.

## Clean-room rule

The replacement is written without reading the old `fractionK01` / `steedStep` bodies and without
consulting Numerical Recipes. Only their signature and contract are used: for x above the series
switch, return e^x K0(x) and e^x K1(x), which `scaledK` then climbs upward to K_n. The old code is
measured only as a black box, through the public `besselK`.

## Method

The integral representation K_ν(x) = ∫_0^∞ e^(−x cosh t) cosh(νt) dt (DLMF 10.32.9), scaled:
e^x K_ν(x) = ∫_0^∞ e^(−2x sinh²(t/2)) cosh(νt) dt. The integrand is even and analytic in a strip
around the real line and decays doubly exponentially, so the trapezoidal rule on the whole line
converges exponentially in 1/step (Trefethen & Weideman, "The exponentially convergent trapezoidal
rule", SIAM Review 56 (2014)). The step shrinks as 1/√x, the width of the integrand's peak, and the
sum stops where the integrand falls below e^(−tail). Both orders come from the same nodes.

`2 sinh²(t/2)` replaces `cosh t − 1`, which would cancel near t = 0.

The rule lives in its own pure file (`besselKIntegral.ts`); `bessel-math.ts` calls it in place of
the old routine. The series below the switch point is unchanged.

## Verification

- mpmath `besselk` at 50 digits over a generated grid of x across the switch point and the large-x
  region, orders 0 and 1 scaled, and higher orders through the recurrence: the maximum relative
  error of the new code, and of the old code measured through `besselK`; the new must be no worse.
- Old-vs-new differential through `=BESSELK(x,n)` over generated x and n, every difference within
  a stated tolerance.
- Census over every golden calling BESSELK, old vs new: no case lost.
- Permanent test: a committed mpmath fixture (generator in `tests/tools/`) and the property that
  BESSELK agrees with it within a stated number of ulps.
