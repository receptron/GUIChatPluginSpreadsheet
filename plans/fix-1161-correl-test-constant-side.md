# fix: CORREL.TEST generated property on a side that never varies (#1161)

Part of #680.

## What fails

`CORRELATION_TEST_SEED=238612 node --import tsx --test tests/engine/test_correlationTests.ts`
stops at "case 18: #DIV/0!" in "each method's p lies in [0, 1] …".

## Engine or test?

The test. Case 18 draws three pairs whose y side is the same number in every row. No
correlation is defined there: scipy's `pearsonr`, `spearmanr` and `kendalltau` all answer NaN,
and CORREL.TEST's documented rule (and its own fixed tests) is `#DIV/0!` for a side that never
varies, as CORREL is. The property assumed every generated sample has a p in [0, 1]; the
generator draws whole numbers from a small range, so a constant side happens now and then.

## Fix

The property states the whole rule: `#DIV/0!` when a side never varies, otherwise a p in
[0, 1]; and in both cases the same answer when the sides swap or one is negated. No engine
change.

## Verification

Find every seed in a wide range whose cases draw a constant side (generator only), run the old
and the new test file on each, and run the new file over a further range of clock-like seeds.
