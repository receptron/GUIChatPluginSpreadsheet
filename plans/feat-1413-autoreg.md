# AUTOREG: autoregressive fit and forecast as statsmodels' AutoReg (#1413)

FORECAST.ETS covers exponential smoothing. `AUTOREG(series, lags, [horizon], [trend])` adds the other
everyday baseline: an autoregression fitted by conditional least squares, as
`statsmodels.tsa.ar_model.AutoReg(z, lags, trend=trend).fit()`.

## Answer

Two columns, one labelled row each: the coefficients in statsmodels' order and with its names (`const`,
`trend`, `y.L1` … `y.Lp`), then `forecast 1` … `forecast h`, the forecasts for the next horizon points
(`.predict(start=len(z), end=len(z)+h-1)`). The layout is the same whether the series is a row or a column.

## Rules (autoreg-math.ts, pure)

- Each value from the lags-th on is regressed on the deterministic terms and the lags values before it,
  by LINEST's own least squares (`fitRegression`): trend `"c"` (the default) a constant, `"n"` none, `"t"`
  the time index counted from 1 as statsmodels' trend column is, `"ct"` both.
- The forecasts run the fitted recursion past the last value, each feeding the next, the time index
  continuing.
- When a column adds nothing to the others (a constant series with a constant and a lag), LINEST drops it;
  statsmodels instead answers the pseudo-inverse's minimum-norm fit, so then the coefficients are pinv(X)·y
  from the existing SVD, singular values at or below statsmodels' rcond share of the largest taken as zero
  (pseudo-inverse-math.ts).
- No term at all (`"n"` with no lags) forecasts 0, as statsmodels does; fewer rows than terms is #NUM!.

## Arguments

- series as AUTOCORREL, PACF and ADFULLER read it (`seriesArg`): one row or column of numbers; a blank or
  text is #VALUE!, an error cell that error.
- lags and horizon are truncated; a negative one is #NUM!; horizon is 1 when left out, and 0 gives the
  coefficients alone; a horizon whose table would not fit a sheet is #NUM!.
- trend is one of the four words in any case; anything else #VALUE!.

## Verification

`tests/tools/generate_autoreg_reference.py` (uv, statsmodels pinned) writes
`tests/engine/fixtures/autoreg-reference.json`: the issue's example and generated AR series under every
trend, with lags from 0 up and horizons above 1. `tests/engine/test_autoreg.ts` compares every case, then
the argument rules both ways, and a generated property with a printed seed: on a series that follows an
AR recursion exactly, the fit recovers its coefficients and the forecasts continue it.
