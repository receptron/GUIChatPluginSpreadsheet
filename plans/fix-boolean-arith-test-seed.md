# fix: generated boolean arithmetic test reads text as Excel does (#788)

## Problem

`tests/engine/test_booleanArithmeticGenerated.ts` checks generated formulas against a reference
evaluator, with a seed drawn from the clock. The reference turns text into a number with JavaScript
`Number()`, which also accepts forms Excel does not read as a number, such as hexadecimal `0x1`.
So `=N(FALSE=TRUE)/(N(0)&("x"&1))` (`0/"0x1"`) was expected to be `0`, while Excel and the engine
answer `#VALUE!`. CI fails whenever the clock picks such a seed.

## Change (test only unless the engine is shown wrong)

1. The reference reads only plain decimal text as a number; other text is `#VALUE!`.
2. Sweep many seeds with the reference beside the engine; explain and fix every further
   disagreement on the side Excel's recordings show to be wrong.
3. Keep the clock seed; a failure names the seed and how to replay it.

## Verification

- Seeds swept sequentially before and after: the failing seeds before, none after.
- The usual checks (format, lint, build, typecheck, test, test:engine, quality).
