# fix: generated boolean-arithmetic reference writes large integers in full (#1209)

Part of #1114.

## What fails

`BOOLEAN_ARITHMETIC_SEED=896308 node --import tsx --test tests/engine/test_booleanArithmeticGenerated.ts`
expects `"2"&(1&0)^(2&0)` to be `"2100000000000000000000"`; the engine answers `21E+20`.

## Engine or test?

The test. `^` binds tighter than `&`, so the formula is `"2" & 10^20`, and Excel writes 10^20 as
text `1E+20` (the engine's rule, `src/engine/generalNumberText.ts`: decimal form up to 20
characters, 15 significant digits). The reference turns an integer into text with JavaScript's
`String()`, which writes every digit below 1E+21 and keeps more than 15 significant digits.

## Fix

The reference leaves a join open for an integer at or above 1E+15 in size, as it already does
for a number that is not an integer. Writing such numbers with the engine's own rule would make
the reference repeat the code under test; the cases given up are few (measured below).

## Verification

Run the old and the new reference over a wide range of seeds: the old fails exactly where a join
meets such an integer, the new fails nowhere, and the decided share per seed barely moves.
