# fix: SPLINE and INTERP for known points far from 1 (#1370)

## Problem

SPLINE answers `#NUM!` when the known x or y are far from 1, though the spline exists and its value is
representable. `slopeSystem` in src/engine/functions/interpolation-math.ts builds scipy's tridiagonal
system on the data as written: `dx ** 2` overflows for widths near the largest number and underflows for
widths near the smallest; the right side `3·(dx·slope + …)` overflows for y near the largest number; the
cubic Hermite piece divides by the width twice. The elimination (tridiagonal.ts) is not the cause.

Widening the view: INTERP shares the slopes `dy / dx`, which overflow when y and x are far apart in size,
and `dy` itself when the y lie on both sides of 0 near the largest number. INTERPOLATE (series-fill-math)
works on positions, not known x, so only its `high − low` can pass the range; it does not share INTERP's
code (pandas answers inf there), so it is left out and filed as #1375. Under natural ends, widths near the
largest number did not fail but lost the cubic term to underflow, answering a wrong number.

## Rule (src/engine/functions/interpolationScale.ts, pure)

- Known x and the x asked are shifted by the power of two that brings the largest known |x| near 1 (below 2);
  known y by the one that brings the largest |y| there. Fit and evaluate on the shifted points, shift the
  answer back by y's power. Shifts by powers of two are exact. The points are shifted only when every
  value comes back exactly; data spanning more than the range of a number is left as written (main's answer).
- scipy's three-point not-a-knot system mixes rows with coefficient 1 and rows with widths, so partial
  pivoting compares a width with 1. On shifted points the 1 becomes the shifted size of 1 (a power of
  two, so it cancels exactly), keeping the pivot choice the data as written makes; it is capped where it
  already exceeds every quantity pivoting compares it with, so it stays finite.

So on ordinary data every operation is the same one shifted, and the answers are the same, bit for bit.

## Verification

- Old and new code side by side over generated ordinary known points: answers compared with `Object.is`.
- Reference: exact rational arithmetic (scipy's CubicSpline fails on these inputs, as the issue notes),
  from a generator in tests/tools, cross-checked against scipy on the points shifted near 1 and shifted back.
- Permanent property test: SPLINE(2^a·x, 2^b·y, 2^a·t) = 2^b·SPLINE(x, y, t), seed printed.
- The rule tested both ways (ordinary, zero, subnormal, near the largest number, empty).
