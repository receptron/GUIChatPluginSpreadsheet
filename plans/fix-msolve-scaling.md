# fix: MSOLVE answers B shifted by a power of two exactly as it answers B (#1415)

## Problem

`tests/engine/test_equilibration.ts` checks MSOLVE(2^k·A, 2^m·B) = 2^(m−k)·MSOLVE(A, B) digit for digit over
generated matrices, with a seed taken from the clock. On main it fails for some seeds, so CI can go red on any PR.

## Root cause

MSOLVE eliminates on A equilibrated by powers of two (R·A·C) and solves for each column of R·B. A column of
R·B was shifted (centred on 1) only when it passed the range of a number; otherwise it stayed where B put it.
So the two sides of the property solve different columns: one sits near 1, the other far above or below it,
and the forward and back substitution on the far one overflows (`#NUM!` where the answer is finite) or runs
through subnormal numbers (last digits lost). Replaying the failing seeds shows, for every one, the unshifted
side clean and the shifted side overflowing or underflowing in the substitution.

Exact rationals (Python `fractions`) settle the `#NUM!` cases: the exact solution is finite, so `#NUM!` is
wrong. The digit cases are elimination error on both sides, neither consistently closer to the exact solution;
the defect is that the arithmetic depends on where B sits.

Centring every column on the middle of its span, the first idea, holds the property but is worse: on a
column spanning many binary places it pushes the top far above 1, and ill-conditioned systems that were finite
become `#NUM!`. One shift chosen from B alone cannot protect both the top and the bottom of the solution.

## Fix

Choose each column's shift from what is solved, in a frame that moves with B (pure, `rightSideSolve.ts`):

1. Shift the column of R·B so its largest entry is in [1, 2) and solve.
2. If that overflows, shift it further down a step at a time until the solution is finite.
3. Solve again with the column shifted so the solution's largest entry sits just under the largest number,
   leaving headroom for the substitution's intermediate values, so its small entries keep their digits.
   When that would shift the solution below its own size (its largest entry is already above the line),
   first solve at its own size, or as near it as the column allows without overflowing, since shifting it
   down would lose small entries the answer itself holds. If no placement is finite, keep the earlier one.

Steps 1, 2 and the headroom placement depend only on B's exponents relative to A's rows and on the solution,
which 2^k and 2^m move together, so both sides of the property do the same arithmetic. The own-size placement
is tied to the answer instead; it is taken only above the headroom line, where it sits higher than the
headroom placement would, and shifts by powers of two are exact, so it gives the same digits unless a frame
overflows (then the headroom placement is taken) or the other frame underflows (where the answer is
subnormal and the property does not compare digits). A system that neither overflows nor underflows is
answered as before.

`balancedRightSide`, `centringExponent` and `solutionShift` in `equilibration.ts` are no longer used and go.

## Verification

- Seed sweep of the property over seeds 0–2999, main against this branch.
- Old against new MSOLVE over generated systems (narrow and wide exponent spreads, with and without large
  shifts), every changed answer judged against the exact rational solution.
- Permanent tests: the issue's seeds pinned; `solvedColumn` moving with its column; and MSOLVE held to the
  exact rational solution (`tests/engine/exactRational.ts`): normwise on generated well-conditioned systems
  with rows and B spread far apart, and entry by entry on diagonal systems whose B spans the number range.
