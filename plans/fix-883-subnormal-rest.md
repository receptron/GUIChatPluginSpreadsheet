# fix: subnormals, rest — zero test, AVERAGE flush, MOD (#883)

Part of #680 (census refresh row 3).

## Goal

SIGN, truthiness, AVERAGE and MOD treat subnormal numbers as Excel does in formulon's `subnormal_flush_ops` recordings (Mac en-US, Mac ja-JP and Windows ja-JP agree).

## Rule, read from the recordings

- Zero test, one-sided: `0 <= x < 2^-1026` is zero to SIGN and to truthiness (IF, NOT, AND/OR/XOR, flags, bare conditions). 2^-1026 is not zero; no negative value is. Comparisons stay exact. TEXT already reads a value this way (`subnormalText.ts`).
- AVERAGE's division (AVERAGE, AVERAGEA, DAVERAGE, AVERAGEIFS) flushes a subnormal mean to 0, as `/` does.
- MOD: a subnormal divisor is #DIV/0!; a subnormal remainder (including a subnormal dividend that is its own remainder) is #NUM!.

## Where

- `src/engine/subnormalFlush.ts` (pure): add `testsAsZero` and `isSubnormal` beside `flushedSubnormal`, so every place Excel reads a subnormal specially names one file.
- `subnormalText.ts`: `formatReadValue` reuses `testsAsZero` (same answers).
- `coerce-boolean.ts`, `condition.ts`: a number is false when it tests as zero.
- `functions/mathematical.ts`: SIGN.
- `functions/statistical-math.ts`: the AVERAGE means flush.
- `excelModulo.ts`: MOD's divisor and remainder.

## Decisions (recommended option, recorded on #680)

- MOD with a negative subnormal divisor or remainder is not recorded. Take the two-sided reading (a subnormal of either sign), as formulon models it: MOD's checks are on magnitude, not the zero test.
- A numeric string read for truthiness follows its number through the same test.

Left out: unary minus leaving a value that tests as zero unchanged (already counted as matching; negation is compiled in many paths), BESSELK, the integer power loop (other rows).

## Verification

- Census old vs new over all four targets: the seven cases per locale newly match, none that matched before fails.
- Old/new differential over generated values for the touched rules; every changed answer is a value the rule names. Generator and property kept as a permanent test.
