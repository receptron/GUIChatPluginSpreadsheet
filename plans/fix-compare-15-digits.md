# Comparison operators at 15 significant digits (#857, part of #680)

## Problem

Excel's `=` `<>` `<` `<=` `>` `>=` compare two numbers at 15 significant digits: `=(71*0.1)=(71/10)` is TRUE. The engine compares the raw doubles and answers FALSE.

## Rule (from the formulon `operators` recordings, identical in Mac en-US, Mac ja-JP and Win ja-JP)

- Each number is rounded to 15 significant digits of its exact decimal value; the rounded values are compared. A bucket, not a tolerance: `(1+1/2^50)=(1+4/2^50)` is TRUE and `(1+4/2^50)<(1+7/2^50)` is TRUE.
- An exact tie rounds away from 0 (`(10^15+5)=(10^15+10)` TRUE). This differs from the General display, which keeps the lower digits on a tie (`fifteenDigits.ts`), so that tie rule is not reused.
- Each value is rounded relative to itself: `0=1E-300` is FALSE, `-1E-300<1E-300` is TRUE.
- Lookups stay exact (`MATCH`, `XLOOKUP` recorded).

## Approach

- `src/engine/fifteenDigitOrder.ts`: a pure `compareAtFifteenDigits(left, right)` over two numbers, ordering by sign, decimal exponent and the 15 digits (no read back into a double, so the largest doubles do not overflow). It reuses the 15-digit scientific split from `fifteenDigits.ts`.
- `textComparison.ts`: `applyComparison` (the operator, used by `foldComparisons` and `condition.ts`) compares two numbers with it. `compareCellValues`, which SORT/SORTBY use, stays exact.
- Every comparison operator in a formula reaches `foldComparisons` (brackets and arguments are evaluated as formulas of their own, arrays element by element), so this one routing covers them.
- Left out, unrecorded: COUNTIF/SUMIF-style criteria, DELTA/GESTEP, sorting, number-format section conditions, QUERY. Not related to `cancellationSnap.ts` / `rootSnap.ts`, which snap an addition's result; this rule changes only how two finished values compare.

## Verification

- census2 old against new over every golden: the recorded `operators` cases newly match; none regresses.
- Old against new over generated number pairs (15-digit equal, differing at digits 16 and 17, near 0, subnormal, both signs, every exponent, integers, `n*0.1` against `n/10`), every operator, in a formula and in criteria: each changed answer is a pair equal at 15 digits or ordered differently at 15 digits; criteria answers do not change.
- `tests/engine/test_fifteenDigitOrder.ts`: the recorded cases, and the generator with the property that the operator agrees with an independently written comparison of `toPrecision(15)` decimal strings.
