# FORECAST.ETS.STAT (#578, part of #548)

`FORECAST.ETS.STAT(values, timeline, statistic_type, [seasonality], [data_completion], [aggregation])` answers a statistic of the fit FORECAST.ETS already makes:

1. alpha
2. beta
3. gamma
4. MASE
5. SMAPE
6. MAE
7. RMSE
8. the timeline's step

- `forecast-ets-math.ts`: `smoothed` takes an optional observer of each one-step forecast, and `oneStepForecasts(values, fit)` collects them. The grid search passes no observer, so fitting allocates nothing more.
- `forecast-ets-stat-math.ts` (pure): `etsStatistic(type, { fit, forecasts, values, step })`.
  - MASE is MAE over the mean absolute change from one value to the next (the naive forecast's error). It is #DIV/0! when the series never changes.
  - SMAPE is the mean of |error| over the mean of |value| and |forecast|, as a fraction.
  - The type is read by its whole part. Below 1 or past 8 it is #NUM!.
- `forecast-ets.ts`: `fitOf` (seasonality and fit) and `fittedSeries` (series, then `fitOf`), shared by `forecastArgs` and the new handler. The handler reads every argument left to right (values and timeline, statistic_type, seasonality, data_completion, aggregation), so the first error in that order is the answer, and only then makes the series and fits it (`seriesOf`, `seasonalityArg` and `fitWith` split out for this).

## Ground truth

formulon's oracle (Excel 365 for Mac, en-US): `forecast_ets` and `argument_shapes_batch8`. The cases that do not depend on Excel's unpublished fit are cited in `tests/engine/test_forecastEtsStat.ts`: the step, and #NUM! for statistic_type 0, 9, 1E+300 and a blank cell. The statistics are tested against the fit they read; for example, RMSE² is the fit's mean squared one-step error.

## Left out

- Excel's alpha 0.751, and its MASE 0 and RMSE 0, for the 16-point seasonal series. Excel's fit reproduces that series exactly. Ours does not, because its first season's deviations are measured from the season's mean with no trend taken out. That is a FORECAST.ETS fitting matter, for its own issue.
- The monthly date timeline (step 31). FORECAST.ETS reads its 28- to 31-day gaps as not whole steps, so it answers #NUM!.
