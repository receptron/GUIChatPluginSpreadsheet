# Time-based rolling windows on ROLLING (#1230)

Part of #1114.

## Goal

`ROLLING(values, "7D", AVERAGE, [min_periods], dates, [closed])` answers what pandas'
`df.rolling("7D", on="date", min_periods=…, closed=…)` answers over irregular dates. A count window
(`ROLLING(values, 7, AVERAGE)`) keeps every answer it has today.

## Shape

- Extend ROLLING rather than add a sibling: a text window is a duration and needs a fifth argument, the
  dates (one per point, the same direction and length as the values). Without dates a duration window is
  #VALUE!, as today. `closed` (sixth argument) is `"right"` (default), `"left"`, `"both"` or `"neither"`.
- min_periods defaults to 1 for a duration window, as pandas does (a count window keeps defaulting to the
  window).
- Duration text is read as pandas' `to_offset` reads it, step for step (`pandas-duration.ts`): components
  `[sign][number][spaces]unit` apart only by spaces, the number optional (`"D"`, `"D1h"`) and possibly a
  decimal; units `D` (or `d`), `h`, `min`, `s`, `ms`, `us`, `ns` (`min`, `us`, `ns` in any case); a
  fraction moved to finer units until whole (`".5ns"` is none); counts and sums held as pandas holds
  them, in signed 64-bit nanoseconds. `"H"`, `"T"`, `"W"`, `"MS"`, `"Dh"` and a duration of zero or less
  are no duration (pandas refuses the first ones; a zero or negative window is an artefact there). Such
  text reads as a count window, as it always has. A committed fixture of generated texts
  (`generate_duration_reference.py`) pins the reader to pandas exactly, refusals included.
- A count window keeps every answer it had: with a fifth or sixth argument it is still the
  too-many-arguments error (#ERROR!).
- Dates are serial numbers (date cells or date text, as the series functions read numbers), compared at
  millisecond resolution so hours and minutes are exact. They must be monotonic, increasing or
  decreasing, as pandas requires; otherwise #VALUE!.

## Window rule (pure, own file `rolling-time-math.ts`)

For point i, with s the direction (+1 increasing, −1 decreasing) and d_j = s·(t_i − t_j) for j ≤ i:
the window is every j ≤ i with d_j < w (`right`, `neither`) or d_j ≤ w (`left`, `both`), and, for
`left` and `neither`, d_j > 0 (a tie with the point's own date is left out, as pandas does). A window
holding fewer than min_periods points is #N/A. An empty window with min_periods 0 is the function over a
blank cell (SUM 0, as pandas' sum; AVERAGE #DIV/0! where pandas writes NaN).

## Verification

- `tests/tools/generate_rolling_time_reference.py` asks pandas for `rolling(Timedelta, closed,
  min_periods)` over generated irregular dates (ties, decreasing runs, fractional days) and several
  functions; `tests/engine/test_rollingTimeReference.ts` compares the engine to its fixture.
- Unit tests for the window rule and the duration reader, both directions.
- Old-vs-new differential of ROLLING with a count window over generated inputs (unchanged answers).
- ROLLING keeps its name; no new function name.
