# fix: test_simulationStats fails on -0 vs 0 for some seeds (#1515)

Part of #1480.

## Cause

The generated-list property asserts `percentileOfSorted(sorted, 0)` equals `sorted[0]` with
`node:assert/strict`'s `equal`, which is `Object.is`. When the smallest generated value is `-0`,
the 0th percentile is `lerp(-0, next, 0)` = `-0 + 0` = `+0`, and `Object.is(+0, -0)` is false.

## Decision

Keep `percentileOfSorted`: numpy 2.5.2 answers the same, `np.percentile([-0.0, 1.0], 0)` is `0.0`
(numpy's `_lerp` adds), and the reply prints both zeros as `0`. The property it states is that the
extreme percentiles are the extreme values as numbers, so the test compares them with `===`.

## Proof

The failing seeds from the issue (484013, 855125) pass; the test fails on them before the change.
