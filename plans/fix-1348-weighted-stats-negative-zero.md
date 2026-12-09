# The weighted statistics property draws no negative zero (#1348)

`tests/engine/test_weightedStatistics.ts` ("generated samples") fails for `WEIGHTED_STATS_SEED=487243`:
the generator rounds a draw just below 0 to `-0`. The pure `weightedMedian` gets that `-0` and answers it;
`MEDIAN` gets the same sample through formula text, where `-0` is written `0`, and answers `+0`.
`assert.equal` tells the two apart.

## Which side is wrong

The generator. The property compares a pure function over the drawn values with a formula over the
same values written as text, so the values must be ones both can carry. A cell holds no negative zero:
Excel has none, a typed `-0` is stored as 0 (`writtenNumber`), and formula text and JSON both write it
`0`. Through a formula, `=MEDIAN.WEIGHTED(...)` never answers `-0`.

## Change

The generator adds `+ 0` to each drawn value, so a draw that rounds to zero is `+0`. No assertion
changes; `-0` stays a value the pure functions accept.

## Verification

The reported seed fails on main and passes here; a seed sweep (1–3000 plus the reported one) before and
after.
