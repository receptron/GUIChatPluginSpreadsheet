# fix: generated date tests model Excel's calendar below serial 61 (#691)

## Goal

Since #683 the engine numbers days as Excel does, with the fictitious 1900-02-29 at serial 60. Some generated tests still build their expected serial with `Date.UTC`, which rolls days over on the real calendar. Where a case crosses February 1900 the model is a day off, and since the seed comes from `Date.now()` CI fails at random. Make the models agree with Excel; the engine does not change.

## Evidence that the engine is right

- Excel's recorded `=DATE(1900,3,0)` is 60 (formulon `mac-365-en_US/golden/datetime.golden.json`, copied into `tests/engine/fixtures/excel-1900-serials.json`). The real-calendar model gives 59.
- Excel's DATE is the serial of the month's first plus the days after it, so `DATE(1900,2,44)` is 32 + 43 = 75. The old model said 76.

## Approach

- Loop every seeded test that models dates over many seeds in one process (a scratch harness re-imports the test file once per seed) to find the failing models.
- `test_dateTimeParts.ts`: the generated DATE check's model becomes `serialFromCivil(year, month, 1) + day - 1`, Excel's rule stated directly. The fixed cases' `serialOf` uses `serialFromCivil` instead of `Date.UTC`. Fixed cases pin `DATE(1900,3,0)` = 60 and `DATE(1900,2,44)` = 75.
- `test_serialParts.ts`: the round trip rebuilds the serial with `serialFromCivil`, which reads 1900-02-29 as 60. `Date.UTC` read it as 1900-03-01, 61. A deterministic sweep over serials 0 to 61.5 covers the band the random draw rarely reaches.
- Tests whose generators stay at or after 1900-03-01, or use only valid in-range dates, are left as they are. Their `Date.UTC` model agrees with Excel there.

## Verification

- The seed loop on main, then on the branch, over the same seeds for each date test. The PR lists the counts.
- `yarn format && yarn lint && yarn build && yarn typecheck && yarn test && yarn test:engine && yarn test:fixtures && yarn quality`.
