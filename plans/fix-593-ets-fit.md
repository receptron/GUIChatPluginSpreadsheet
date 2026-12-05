# fix #593: fit FORECAST.ETS as Excel does

## Problem

FORECAST.ETS, its CONFINT and STAT fitted statsmodels-form Holt-Winters with a grid and pattern search. Excel's recorded answers (formulon's oracle, Mac Excel 365) differ: no trend taken out of the first season, α 0.42 where Excel picks 0.751, an RMSE where Excel has 0, and `#NUM!` where Excel answers (a target inside the series, confidence 0, a short series).

## Ground truth

formulon (`src/eval/holt_winters.cpp`, `forecast_ets_lazy.cpp`, `ets_series.cpp`; Apache-2.0) reproduces the recorded answers. IronCalc records no ETS cases. The recorded cases are copied to `tests/engine/fixtures/forecast-ets-excel.json` and each is a test.

## Approach

- `etsHoltWinters.ts` (pure): a line-by-line port of formulon's fitter, keeping its arithmetic order and its flushing of subnormal products and quotients:
  - short series padded along the trend;
  - holdout split;
  - moving-average starting season and least-squares starting trend with Excel's rounding;
  - α, β, γ as the first minimum over fixed candidate tables;
  - the final pass with its error statistics;
  - the unsteady-trend fallback;
  - the forecast, the variance per step, and the rule that snaps a negligible result to zero.
- `forecast-ets-target.ts` (pure):
  - the season length the fit runs with (1 detects; 0, or an argument covering 70% of the series, means none);
  - where a target falls on the grid (a whole step, or between two, snapping within a thousandth of a step; `#NUM!` beyond 2147483647 steps or 2^53);
  - the forecast there (back into the series as far as the first value);
  - the interval there (interpolated variance, from zero at the last value).
- `forecast-ets.ts` is wired to these: confidence 0 is allowed and a seasonality argument up to 8784 is accepted.
- STAT reads the fit's own statistics. MASE is 0 when the values never change, as formulon has it.
- The old fit is deleted, along with its statsmodels fixture and generator.

## Left out (separate issues)

Recorded cases this PR does not cover:

- monthly date timelines: `forecast_ets_date_timeline_*` (formulon `ets_calendar.cpp`);
- grid building, i.e. text and boolean cells dropped and a single point being `#DIV/0!`: `forecast_ets_single_point` (`ets_grid.cpp`, `prepare_series`);
- seasonality detection: `forecast_ets_auto_detect_noisy_series` (`ets_detect.cpp`);
- array and range targets lifted per element: `forecast_ets_array_target_*`, `forecast_ets_confint_array_target_second`, `forecast_ets_range_target_second`.

## Tests

- Every recorded case in scope, through the engine.
- Generated series (seasons 1 to 12, lengths 2 to 41):
  - α, β, γ come from the candidate tables;
  - the season slots sum to zero;
  - the variance is σ² one step ahead and does not shrink after that.
- Target placement, the forecast and interval at a target, and the season-length rule, normal and abnormal.
