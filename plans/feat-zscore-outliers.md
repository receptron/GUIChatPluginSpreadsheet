# ZSCORE and OUTLIERS

pandas' z-score and the usual outlier fences as spreadsheet functions, beside the time series functions.

- `src/engine/functions/outliers-math.ts` (pure): `zScores` — `(x − mean) / std` with ddof 1, `#DIV/0!` per
  point below two values or with no spread (pandas' NaN); `outlierFlags` — the IQR fences from the
  quartiles `percentileInclusive` computes (pandas' linear `quantile`), or `|z| > threshold`.
- `src/engine/functions/outliers.ts`: the handlers; the series read by `seriesArg` (exported from
  time-series.ts), the method `"iqr"` or `"zscore"` in any case, the threshold 1.5 or 3 by default.

Tests: `tests/engine/test_outliers.ts`, pinned to pandas 3.0's numbers, the errors, and generated
properties (z-scores sum to 0 with a sample variance of 1; nothing inside the quartiles is an outlier).
