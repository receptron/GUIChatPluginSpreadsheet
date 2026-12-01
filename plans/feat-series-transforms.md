# DIFF, PCTCHANGE and ROLLING

pandas' `diff`, `pct_change` and `rolling(window, min_periods).agg(f)` as spreadsheet functions, beside
AUTOCORREL, EMA and DECOMPOSE.

- `src/engine/functions/series-transforms-math.ts` (pure): `difference`, `percentChange` (a point combined
  with the one `periods` before it, `#N/A` where there is none, `#NUM!` for a fraction of a period) and
  `rollingWindows` (each point's span, null below min_periods; `#NUM!` for a window below 1 or a fraction,
  or a min_periods outside 0…window, where pandas raises).
- `src/engine/functions/series-transforms.ts`: the handlers. The series is read by `seriesArg` from
  time-series.ts (a blank or text is `#VALUE!`, an error passes on) and answered along it. ROLLING's
  function is read by `aggregatorFor`, as GROUPBY reads it, and given each window as a column.
- Where pandas writes NaN because there is no point at the distance or the window is too short, the
  answer is `#N/A`. A change from 0 divides by 0 and is `#DIV/0!`, as `=0/0` is in a spreadsheet: pandas'
  inf, and its NaN from 0 to 0, alike. A result past the largest number (pandas' inf from an
  overflow) is `#NUM!`, as Excel answers an overflow; ROLLING applies the same to the function's answer.

Tests: `tests/engine/test_seriesTransforms.ts`, pinned to pandas 3.0's numbers, the errors, and generated
properties (differences rebuild the series, a change is the difference over the earlier point, a rolling
sum is a difference of running totals, a window of 1 is the series).
