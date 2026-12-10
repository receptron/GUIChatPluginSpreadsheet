# fix: shifting by a power of two rounds once in the subnormal numbers (#1391)

## Problem

`tests/engine/test_equilibration.ts` draws its seed from the clock and failed for seed 310859:
MDETERM(D·A) and det D · MDETERM(A) differed in the last digit of a subnormal result.

## Finding (exact-rational ground truth)

- `timesPowerOfTwo` (`src/engine/functions/scaledNumber.ts`) multiplies by 2^−1000 first when the
  exponent is at least 1000 in size, then by the rest. When the first product already lands in the
  subnormal numbers it is rounded there, and the second multiplication rounds it again.
- In the seed 310859 case the test's expected side went through that path: MDETERM(A) · 2^total lies
  between two subnormal numbers, nearer one of them, and the two roundings ended on the other.
  MDETERM(D·A) itself was the single rounding of its own value (its mantissa is near 1, so the first
  step stays normal).
- The exact determinant of D·A (Python `fractions`) rounds to the neighbour of MDETERM's answer: MDETERM(A)
  is itself a rounding of the exact det(A), so no elimination result is held to the exact determinant
  digit for digit. The property compares MDETERM(D·A) with det D · MDETERM(A) rounded once, which holds
  digit for digit because row shifts leave the elimination unchanged.
- The same double rounding reaches engine answers: MINVERSE shifts each entry back with `timesPowerOfTwo`,
  and an entry that is small and shifted down by 2^1000 or more was rounded twice. Checked against the
  exact inverse, the old answer was one unit off and the new one is the correctly rounded value.

## Fix

- `timesPowerOfTwo` first brings the value exactly near 2^(its final exponent) in steps that stay normal,
  then applies the last power of two in one multiplication, so the answer is rounded once.
- Tests:
  - an exact dyadic oracle (`tests/engine/exactDyadic.ts`, BigInt, shares no code with the engine):
    `exactlyTimesPowerOfTwo`, and an exact determinant by Bareiss elimination;
  - `test_scaledNumber.ts`: generated values and exponents, aimed at the subnormal numbers, held to the
    oracle (seed printed, `SCALED_NUMBER_SEED`);
  - `test_equilibration.ts`: the expected side is shifted by the oracle, so MDETERM's check now covers
    subnormal results instead of skipping them; the seed 310859 case and a MINVERSE case with a
    subnormal entry are pinned; a generated test aims MDETERM at the subnormal numbers and checks it
    digit for digit against det D · MDETERM(A) rounded once and against the exact determinant
    (distance no more than the shifted MDETERM(A)'s plus half the smallest number).

## Verification

- Old vs new over generated matrices and generated (value, exponent) pairs: every changed answer is
  subnormal, and each moved to the single rounding; MDETERM, MSOLVE and MCHOLESKY answers did not change.
- Seed sweep of the property tests on old and new code: MDETERM failures disappear; MINVERSE and
  MCHOLESKY do not fail on either.

## Left out

- MSOLVE fails the same test on some seeds on main, by another mechanism (near the largest number, an
  intermediate of the elimination overflows, or the right side is centred differently): #1415.
- `pairScale.ts` has its own `timesPowerOfTwo` with the same stepping: #1416.
