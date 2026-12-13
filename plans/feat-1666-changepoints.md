# CHANGEPOINTS: change-point detection (#1666)

Part of #1675.

## Goal

`CHANGEPOINTS(series, [method], penalty_or_count, [min_size])` spills the 1-based positions where a
new segment of the series starts, under an L2 (squared deviation from the segment mean) cost:

- `"pelt"` (the default): ruptures 1.1.10 `Pelt(model="l2", min_size, jump=1).fit(x).predict(pen)`.
- `"binseg"`: `Binseg(model="l2", min_size, jump=1).fit(x).predict(n_bkps)`.
- `"dynp"`: `Dynp(model="l2", min_size, jump=1).fit(x).predict(n_bkps)`.

ruptures' breakpoint b (the end of a segment, counted from 0, exclusive) is the position b + 1
where the next segment starts; its last breakpoint, n, starts nothing and is dropped.

## Ground truth

ruptures 1.1.10 with numpy 2.5.2, run by `uv run --with`. A generator writes
`tests/engine/fixtures/changepoints-reference.json` with each case's breakpoints and
`cost.sum_of_costs(bkps)`. The tests require identical breakpoints and a cost within 1e-9.

## Design

- `changepoint-cost-math.ts`: the L2 segment cost from prefix sums of the centred series, so each
  segment costs O(1). Centring removes the mean's share of the cancellation.
- `changepoint-math.ts`: ruptures' three searches, ported literally, including the details that
  decide its breakpoints:
  - PELT keeps candidate starts below min_size that have no partition. Its pruning zips the
    candidate list with the list of subproblems, which skips those starts, so the two are
    misaligned. The port keeps that pairing.
  - Partition totals are summed left to right, segment by segment, as Python's `sum` over the
    partition dict adds them. Ties go to the earliest candidate (`min`).
  - Binseg takes the first segment with the largest gain. Within a segment it takes the largest
    gain, and on a tie the later breakpoint (`max` over `(gain, bkp)` tuples). It stops early when
    no segment can be split.
  - Dynp is the exact dynamic programme over the last breakpoint, tried in ascending order. It
    reports its steps to a `WorkMeter`, and it is refused before it starts when count·n² would pass
    a fixed budget.
  - `sanity_check` is ruptures' own; when it fails, the answer is #NUM!.
- `changepoints.ts`: the handler. It reads the series with `seriesArg` (time-series.ts) and checks
  the size with `enoughPoints` (arima-args-math.ts), as the other series functions do.

## Rules and errors

- A blank, text or error point is #VALUE!, or that point's error (`seriesArg`).
- A method other than the three, in any case, is #VALUE!.
- #NUM! answers each of these:
  - a PELT penalty at or below 0;
  - a count that is not a whole number from 0;
  - a min_size that is not a whole number from 1 (2 when left out);
  - a count or min_size that cannot fit the series (ruptures' sanity check);
  - more than 10,000 points;
  - Dynp past its work budget.
- No change point found is #N/A.

## Tests

- `tests/engine/test_changepoints.ts`:
  - the fixture checks: identical breakpoints, and a cost within 1e-9;
  - a sheet test with a column series and a row series.
- `tests/engine/test_changepointRules.ts` covers the rules both ways. Its properties print their
  seed and read `CHANGEPOINTS_SEED`:
  - every answer is strictly increasing, and each segment is at least min_size long;
  - Dynp's cost is at or below Binseg's for the same count;
  - the prefix-sum cost equals the two-pass cost on random segments;
  - Dynp's metered work stays within its predicted budget.
