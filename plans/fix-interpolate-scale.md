# fix: INTERPOLATE between known values far apart near the largest number (#1375)

## Problem

INTERPOLATE (src/engine/functions/series-fill-math.ts, `between`) forms `high − low` and multiplies it by
the distance in positions before dividing. For known values on both sides of 0 near the largest number the
difference passes it, and for a difference near the largest number the product does, so a missing point
whose value on the line is representable answers #NUM!. pandas answers inf there; the reference is the line
through the two points, worked exactly.

Widening the view: positions are whole numbers, so only the known values can pass the range. CUMSUM,
CUMPROD, CUMMAX and CUMMIN answer the running total itself, which is past the range when they fail. INTERP
and SPLINE were fixed in #1370. PERCENTILE and the other "interpolated" rules work on different data and
are not part of this.

## Rule

The rule interpolationScale.ts (#1370) uses for y, applied to each missing point's own two known values:
shift them by the power of two that brings the larger near 1, only when both come back exactly, draw the
line there, and shift the answer back. The pair, not the column: a point depends only on its two neighbours,
and a shift taken from a huge value elsewhere in the column would push a segment of small values into the
subnormal numbers and lose digits. The lossless-exponent check is shared from interpolationScale.ts.

## Verification

- Old and new INTERPOLATE side by side over generated columns, magnitudes mixed within a column included,
  compared bit for bit with `Object.is`.
- Exact rational answers for the extreme cases; a permanent property test that INTERPOLATE of 2^b·y is
  2^b·INTERPOLATE(y), seed printed.
