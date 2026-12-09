# fix: MINVERSE, MDETERM, MSOLVE and MCHOLESKY near the largest and smallest numbers (#1365)

## Problem

`decompose` (src/engine/functions/matrix-math.ts) eliminates on the matrix as written. Entries near the
largest number overflow the elimination (`-1E308 - 1E308`), and MINVERSE then answers a wrong matrix
instead of the inverse or an error. Widening the view found the same family of faults in every function
that shares the step:

- MINVERSE / MDETERM: overflow in elimination; the scaled-pivoting size `scale · |entry|` underflows to 0
  for rows far apart in size, so a regular matrix is called singular (MDETERM 0, MINVERSE #NUM!); the
  determinant's running product of pivots overflows or underflows though the determinant does not.
- MSOLVE (#1100): already row-shifted, but loses entries more than the range of a number below their
  row's largest, and B shifted with A's rows can pass the range.
- MCHOLESKY (#1100): no scaling; entries near the smallest number lose digits in the products.
- MEIGEN, MSVD, MRANK, MNORM: already shifted by a power of two; no change.
- MMULT, MTRACE: no elimination; an overflow there is the sum itself (numpy answers inf too). Left as is.
- SPLINE's tridiagonal solve: the overflow is in building the system, not the elimination. Filed as #1370.

## Decision

Excel has no recordings for these inputs (the formulon oracles hold none), and numpy.linalg fails on
them too (it is unscaled LAPACK). The reference is exact arithmetic on the doubles given: the answer
rounded once, or #NUM! when it is past the largest number (or the matrix is singular).

## Rule (src/engine/functions/equilibration.ts, pure)

- Each row of A is shifted by the power of two that brings its largest entry into [1, 2). Only when that
  would carry a nonzero entry below the smallest normal number are the columns shifted too, by exponents
  worked out on the entries' exponents (so no step underflows).
- MINVERSE / MDETERM / MSOLVE eliminate on R·A·C and shift the answer back; MDETERM carries the pivots'
  product as mantissa and exponent. A non-finite answer is #NUM! (whole, as MSOLVE already answered).
- MSOLVE's B is shifted with A's rows; a column of it that would then pass the range is centred on 1.
- MCHOLESKY works on A shifted by an even power of two and shifts L back by half of it.

Shifts by powers of two are exact and row shifts leave scaled partial pivoting's choice unchanged, so on
ordinary matrices the answers are the same digit for digit.

## Verification

- Old and new code side by side over generated ordinary matrices: identical answers, compared bit for bit.
- tests/tools/generate_matrix_scale_reference.py writes tests/engine/fixtures/matrix-scale-reference.json
  (exact rational answers, numpy on the matrix as written for comparison); tests/engine/test_matrixScaleReference.ts.
- tests/engine/test_equilibration.ts: the rule both ways, and generated scale-invariance properties.
