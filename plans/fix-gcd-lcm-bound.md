# Fix: GCD and LCM refuse values from 2^53 up (#350)

## Problem

The bound in `wholeNonNegatives` was checked after the 15-digit rounding, which takes 2^53 down below it.

## Change

`functions/integer-math.ts`:
- `wholeNonNegatives` checks the value as given against 2^53 (`FIRST_UNSAFE_INTEGER`) before truncating;
- LCM's result check uses the same constant (`>= 2^53`, the same test as before).

## Out of scope

The 15-digit rounding of values below 2^53 (`LCM(2^52,2)` is 4503599627370500) is unchanged.

## Verification

`tests/engine/test_moreMathematical.ts`: values at and past 2^53 for both functions (directly and through a formula), the largest values below it, and LCM's result bound.
