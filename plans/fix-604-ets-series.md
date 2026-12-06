# FORECAST.ETS: prepare the series as Excel does (#604)

## Problem

Against formulon's recorded Mac Excel 365 answers (`forecast_ets.golden.json`):

- a monthly date timeline (gaps of 28 to 31 days) is refused with `#NUM!`; Excel forecasts it, puts the
  target on a calendar-month grid, and reports the step as 31;
- a single point answers `#NUM!`; Excel answers `#DIV/0!`;
- a pair whose time or value is text or a boolean is `#VALUE!` here; Excel drops the pair (text counts as
  1 under COUNTA).

Our series builder takes the smallest gap as the step and asks every gap to be a whole number of steps.
Excel instead picks the step from a histogram of the gaps, tells calendar steps (months, quarters,
half-years, years) apart from fixed ones, and rebuilds the grid backwards from the last point.

## Approach

Port formulon's series preparation (Apache-2.0, commit `e49de9e5`), keeping its arithmetic order:

- `etsBits.ts`: the bit-level comparisons and guarded quotients formulon's series code uses;
- `etsCalendar.ts` (`ets_calendar.cpp`): serial ↔ date, month steps, the month walk, and the calendar
  branch of `target_position`;
- `etsStep.ts` (`detect_step` in `ets_grid.cpp`): the step histogram and calendar classification;
- `etsGrid.ts` (`build_grid` in `ets_grid.cpp`): the backward grid rebuild, aggregation and filling;
- `etsSeries.ts` (`ets_series.cpp`): reading pairs, the ordering sort, and `prepare_series`.

`forecast-ets.ts` reads cells into formulon's cell kinds and uses the prepared series; `forecast-ets-target.ts`
places a target on a calendar grid when the timeline is one. List the new files in `THIRD_PARTY_NOTICES`.

Out of scope: seasonality detection and array targets (#605); the aggregation argument 0, which formulon
rejects and we read as AVERAGE (no recorded case).

## Verification

- The recorded cases join `tests/engine/fixtures/forecast-ets-excel.json`.
- Unit tests for the calendar arithmetic, step detection and grid, normal and abnormal inputs.
- The oracle harness over `forecast_ets.golden.json` and `argument_shapes_batch8.golden.json` (FORECAST.ETS
  cases) before and after.
