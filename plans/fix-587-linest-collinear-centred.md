# Fix #587: LINEST leaves out an x far from 0 as collinear

## Problem

`orthogonalise` kept a column when the part left after the earlier columns was more than
`COLLINEAR_TOLERANCE` times the column's own size. With a constant first, that size is dominated by
the column's distance from 0, so `=1E12+1 … 5` (whose part left after the constant is its exact
spread) was left out, and LINEST answered slope 0 where SLOPE answers 0.8.

## Rule (`src/engine/functions/collinearity.ts`, pure)

`addsToFit(sizes, rows, keptBefore)` keeps a column when:

- what is left of it is more than `COLLINEAR_TOLERANCE` times its spread: its size after the constant
  in a fit with one, its own size in a fit without (so a fit without a constant is judged as before);
- what is left is more than `ROUNDING_ALLOWANCE · rows · ε` times its own size, the most that rounding
  of its values can leave on an exactly collinear column (a constant column of 0.1, or 2·x at 1E12);
- fewer columns than rows are kept so far: past that every column is collinear in exact arithmetic,
  whatever rounding leaves of it.

## What changes

- A column the old rule kept and the new rule leaves out: only in a design with at least as many
  columns as rows, where an earlier column is now kept and the row limit is reached sooner.
- A column the old rule left out and the new rule keeps: a column far from 0 against its spread.
- Where the kept columns are the same, the answers differ only in their last digits, from the
  second projection pass below.

## Second projection pass (`src/engine/functions/projection.ts`, pure)

Keeping columns far from 0 exposed a loss the old rule hid by leaving them out: once a column's sum
passes 2^52, its mean is off by a part of its spread, what one Gram–Schmidt pass leaves is not
orthogonal to the constant, and the slope is wrong in its fifth digit (x near 1E15, found in review).
`projectedOut` now projects twice and adds the second pass's shares to the first ("twice is enough"),
for every column and for y. It never changes which columns are kept.

## Verification

- Differential run of main's `linest-math.ts` beside the new one over generated designs (offsets 0 to
  1E15, exact multiples, constants, near-collinear columns, with and without a constant); compare
  the kept flags and every value of the fit.
- Newly kept columns checked against exact rational least squares over the cells' doubles
  (python3, `fractions.Fraction`), and against `numpy.linalg.lstsq`.
- One pass beside two over generated designs, both against exact least squares: the kept flags never
  differ; the worst error falls; the cases where two passes are worse are ill-conditioned designs
  (condition number near 1E9), where errors of that size are expected of either.
- Tests: `tests/engine/test_projection.ts` (the residual of whole numbers up to 2^53 is their exact
  deviations, a generated property; the edges: no basis, a vector in the basis, zero, NaN, empty),
  `tests/engine/test_collinearity.ts` (the rule both ways) and in `tests/engine/test_linest.ts`
  the issue's case, x near 1E15 to every digit, a generated property over whole-number x near 1.7E12 against the exact least-squares line
  (integer arithmetic; SLOPE itself loses digits near 1E14, a separate issue), and a generated property that a column twice another or of one value is still left out.

## Ground truth

Neither IronCalc's LINEST_LOGEST workbook nor formulon's regression oracle records a column far from
0, so the threshold itself is not checked against Excel; formulon's collinear case (two columns of
one value) still answers `0, 0, 2.5`.
