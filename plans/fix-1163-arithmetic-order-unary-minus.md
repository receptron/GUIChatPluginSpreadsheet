# fix: generated arithmetic-order reference negates as Excel's unary minus (#1163)

Part of #680.

## What fails

`ARITHMETIC_SEED=2422` (and `889227`) fail `tests/engine/test_arithmeticOrder.ts`: for
`=-((((1E-10^-1)/(1/1E-300))^(0.1+(1E-300^1E-10))))` the reference expects `-1.00004e-319`, the
engine answers `1.00004e-319`.

## Engine or test?

The test. A power with a fractional exponent keeps a subnormal result, and Excel's unary minus
returns a value its zero test reads as zero (from 0 up to below 2^-1026) unchanged: formulon
`subnormal_flush_ops` records `=-EXP(-720)*2^600` as positive and
`=-(2^-1022*(1+2^-4)-2^-1022)*2^600` as negative, on Mac en-US and Windows ja-JP alike. The engine
follows that since #988 (`src/engine/unaryMinus.ts`); the other generated models
(`signedArithmetic.ts`, `cancellingFormulas.ts`) were brought along, this one was not.

## Decision

Model the rule in the reference rather than leave the band open: it is one comparison taken
from the recorded Excel answers, written in the test without importing engine code, and it keeps
every generated case decided. (Recorded on #680 as the recommended option.)

## Fix

The reference's negation keeps a value from 0 up to below 2^-1026 and negates every other value.

## Verification

Old and new over a wide range of seeds, in-process: the old fails exactly where a negation meets
such a value, the new nowhere; seeds 2422 and 889227 pass.
