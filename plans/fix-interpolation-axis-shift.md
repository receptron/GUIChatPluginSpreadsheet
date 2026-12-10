# fix: SPLINE and INTERP shift known points near 1 when known y cannot be shifted exactly (#1437)

## Problem

`shiftedNearOne` (src/engine/functions/interpolationScale.ts) shifted known points near 1 only when both
axes came back exactly, and otherwise left both as written. Known y spanning past the range of a number
(a subnormal beside values far above 1) cannot be shifted exactly, so x near the largest or smallest
number stayed as written too. SPLINE then divides y by widths near the largest number, the curvature and
cubic terms underflow, and the answer is far off (a sign flip under natural ends) or #NUM!.

## Rule

Whenever x's shift is exact, shift x. Shift y by its own power of two where that is exact; where it is not
(y spanning past the range), shift y down only as far as y over the cube of the narrowest shifted width
needs to stay below the largest number with some headroom, and not at all where it already does. Any such
shift loses digits only below the largest |y| times the smallest number; a known x answers its known y as
written where it lost any. Where x's shift would lose a value, both stay as written, as before.

A first version shifted x alone and fell back to the points as written when the answer was not finite;
review found inputs where x near 1 with y far above 1 passed the largest number in the cubic terms and the
fallback answered main's far-off value. A second version shifted y fully; review then found a tiny answer
next to a tiny known y losing its digits where no shift of y was needed. Shifting y only as far as the
cubic terms need answers both close to exact.

## Widening the view

INTERP shares the shift. Its line depends only on x's two neighbours, so it now shifts just that pair (as
INTERPOLATE does since #1375): a y shift taken from a far value would push a segment of small values
below the smallest number. Outside the known x it answers the end y as written. Its answers where every
value shifts exactly are unchanged.

## Verification

- The exact fixture (tests/tools/generate_spline_scale_reference.py, exact rational spline) gains the
  issue's points and generated points with y spanning past the range at three x scales.
- Old vs new over generated spanning-y inputs against the exact answer, and bit for bit elsewhere.
- A property: SPLINE(2^a·x, y, 2^a·t) = SPLINE(x, y, t) for spanning y, bit for bit, seed printed.
