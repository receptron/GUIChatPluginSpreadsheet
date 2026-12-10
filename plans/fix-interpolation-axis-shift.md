# fix: SPLINE and INTERP shift x alone when known y cannot be shifted exactly (#1437)

## Problem

`shiftedNearOne` (src/engine/functions/interpolationScale.ts) shifted known points near 1 only when both
axes came back exactly, and otherwise left both as written. Known y spanning past the range of a number
(a subnormal beside values far above 1) cannot be shifted exactly, so x near the largest or smallest
number stayed as written too. SPLINE then divides y by widths near the largest number, the curvature and
cubic terms underflow, and the answer is far off (a sign flip under natural ends) or #NUM!.

## Rule

Shift each axis on its own merits: x whenever its shift is exact, y whenever its shift is exact. Where x
is shifted alone and the answer on those points is not finite, answer on the points as written, since y
far above 1 over widths near 1 can pass the largest number where the widths as written keep it in range;
such an answer is then exactly what main answered. Where x's shift would lose a value, both stay as
written as before: y shifted alone over x far from 1 can make the curvature underflow without notice.

## Widening the view

INTERP shares the shift, so it follows the same rule (its line has no cubic term; its answers on
ordinary data are unchanged). No other function uses `shiftedNearOne`.

Left out: known y within a small factor of the largest number together with a subnormal y still pass
the largest number on either path; that needs y shifted with a loss confined to the tiny values.

## Verification

- The exact fixture (tests/tools/generate_spline_scale_reference.py, exact rational spline) gains the
  issue's points and generated points with y spanning past the range at three x scales.
- Old vs new over generated spanning-y inputs against the exact answer, and bit for bit elsewhere.
- A property: SPLINE(2^a·x, y, 2^a·t) = SPLINE(x, y, t) for spanning y, bit for bit, seed printed.
