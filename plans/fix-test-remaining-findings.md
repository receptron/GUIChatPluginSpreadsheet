# Clear the remaining oxlint and knip findings under tests/ (#928)

scoria uploads a capped sample of each tool's findings, so the open alerts never show the whole list. This plan works from the tools run directly over `tests/`:

- `oxlint -D correctness -W suspicious -W perf --format json tests`
- `knip --reporter json --no-progress --no-exit-code`, filtered to `tests/`
- `jscpd . --min-tokens 50`, filtered to clones touching `tests/`

## Changes (test-only)

- `no-accumulating-spread`: the running-sum and offset reducers (`test_seriesTransforms`, `test_blankElementText`) and the Pascal triangle reducer (`test_combinaMultinomial`) append with `concat`, wrapping the row (`concat([row])`) so it is not flattened.
- `no-loss-of-precision` (`test_linest`): the intercept numerator is written as the double it parses to, so the expected value is the same double.
- `approx-constant` (`test_fractionLayout`): the input `3.14159` is written as `314159 / 100000`. It is the same double, since both the literal and the division round to nearest.
- `no-new` (`test_functionArguments`): `new SpreadsheetEngine()` had no effect. The constructor only stores options, and the functions are registered when the engine module loads, which `formulaAnswers.ts` already imports. The statement and its import go.
- knip: the exports and types in tests helper modules that nothing imports lose `export`.

## Left out

- jscpd clones between `src/` and a test (`cashFlowMath`/`test_rateSearch`, `fifteenDigits`/`fifteenDigitPairs`, `rangeChainBounds`/`rangeChainGenerator`, `queryConditions`/`test_fifteenDigitOrder`): removing them means exporting from `src/`, which is out of scope here.
- The import header shared by `test_earlyTableFixedPoint.ts` and `test_loopThroughTableAcrossSheets.ts`: it has no code to share.

## Proof

- Per changed test file, and for every test file that imports a changed helper: tests / pass / fail counts are the same before and after.
- The registry lists the same functions whether a test loads the engine through `formulaAnswers.ts` or constructs `SpreadsheetEngine`.
- Breaking the code under a few changed tests makes them fail.
