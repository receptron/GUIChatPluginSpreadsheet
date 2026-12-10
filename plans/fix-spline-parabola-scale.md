# fix: SPLINE's three-point parabola, scale-free and close to exact (#1432)

## Problem

`tests/engine/test_interpolationScale.ts` draws its seed from the clock and fails on main for some seeds
(851115 and 481333 among them): SPLINE under not-a-knot over three known points, scaled by 2^a in x and
2^b in y, does not answer 2^b times the unscaled answer, even within the tolerance the test allows for
three points.

## Root cause

Three points under not-a-knot are the parabola through them (scipy's documented special case). The engine
solved scipy's 3×3 system for the knot slopes with partial pivoting, then evaluated the cubic Hermite piece.
Two things follow:

- the pivot compares a width with 1, which depends on the scale of x, so the engine carried a "size of 1"
  (`shiftedUnit`) into the shifted system to keep the pivot of the data as written. A power-of-two shift of
  x changes that size, so the scaled and unscaled points can take different pivots and round differently;
- the Hermite piece carries a cubic term that is exactly 0 for a parabola but not in rounding. Evaluated
  far outside a narrow end piece, that term is multiplied by the cube of the distance over the width, so
  the answer can be far from the parabola. The seed failures are this shape: two close known x and an x
  asked far past them.

## Widening the view

The sweep over the test's seeds fails only SPLINE not-a-knot over three points; INTERP and SPLINE with
other point counts or natural ends hold bit for bit. With more points the system has no width-vs-1
comparison and the cubic term is real.

## Rule

Answer three points under not-a-knot as the parabola itself, in Newton form anchored at the known point
nearest the x asked, on the points shifted near 1 (interpolationScale.ts), shifted back. It is the value
scipy defines; it uses no size of 1, so a power-of-two shift of either axis gives the same shifted points
and the same answer bit for bit; a known x answers its known y exactly. `shiftedUnit` and the three-point
system go away. The rule lives in its own pure file.

## Verification

- Old and new over generated three-point inputs (the property test's shape, spreadsheet-like decimals,
  and close x asked far away) against the exact parabola in rational arithmetic: counts of closer, farther
  and equal answers, and the worst error against a forward error bound.
- A permanent property test: within a small multiple of the forward bound of the exact parabola, seed
  printed. The scaling property drops its three-point tolerance and holds bit for bit.
- A seed sweep of the scaling test before and after; the range is in the PR.
