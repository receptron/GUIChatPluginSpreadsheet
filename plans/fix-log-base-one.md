# Fix: LOG with base 1 is #DIV/0! (#346)

## Problem

`logWithBase` returned #NUM! for base 1. Excel returns #DIV/0! (it divides by ln(1) = 0).

## Change

`math-ops.ts` `logWithBase`: the order is
1. a number that is not positive → #NUM!;
2. a base that is not positive → #NUM!;
3. base 1 → #DIV/0!.

## Verification

`tests/engine/test_mathematicalFunctions.ts`: base 1 with several numbers, the number error taking precedence over base 1, and IFERROR catching it through a formula.
