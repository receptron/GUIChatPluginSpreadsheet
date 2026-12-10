# GRANGER.TEST and KPSS.TEST (#1459)

Two time-series tests beside ADFULLER, as statsmodels 0.15.0's `grangercausalitytests` and `kpss`.

- `GRANGER.TEST(y, x, maxlag)`: whether past x helps predict y. For each lag L from 1 to maxlag,
  y is regressed on a constant and its own L lags, then on those plus x's L lags, over the rows L
  lags leave (statsmodels' `lagmat2ds(trim="both")` per lag); a row per lag spills under a header:
  lag, F (`ssr_ftest`), its P-value, df den, df num, chi-square (`ssr_chi2test`) and its P-value.
  The column order is statsmodels' `column_stack([y, x])`: the series tested for being caused first.
  - maxlag must be a whole number from 1, and n > 3·maxlag + 1 (`#NUM!` otherwise, statsmodels'
    "Insufficient observations"); y and x of different lengths `#N/A`.
  - a lagged column that never varies (statsmodels' InfeasibleTestError) or a perfect fit is `#DIV/0!`.
  - lagged columns that cannot be told apart are `#NUM!`, as in ADFULLER (statsmodels' pinv answers
    anyway, with a rank its rounding decides).
- `KPSS.TEST(series, [regression], [nlags])`: "c" (the default) or "ct" residuals, η = Σ(cumsum)²/n²
  over the Newey-West variance with Bartlett weights; nlags "auto" (the default, Hobijn et al.),
  "legacy" (⌈12·(n/100)^¼⌉) or a whole number below n. Spills label/value rows like ADFULLER:
  statistic, p-value, lags used, critical values at 10%, 5%, 2.5% and 1%. The p-value is
  interpolated in the table and clipped to 0.01..0.1 as statsmodels; when clipped its label says the
  actual p is smaller or greater (statsmodels' InterpolationWarning).
  - a series whose residuals vanish (constant, or a straight line for "ct") is `#DIV/0!`, where
    statsmodels answers nan or raises.

Rules go in pure `src/engine/functions/granger-math.ts` and `kpss-math.ts`, reusing `fitRegression`
(OLS), `fUpper` / `chiSquareUpper`, the power-of-two scaling ADFULLER uses (pairScale.ts) and the
series reading (`seriesArg`); the handlers sit beside ADFULLER in `time-series-diagnostics.ts`.

Tests: `tests/tools/generate_time_series_diagnostics_reference.py` (statsmodels 0.15.0, numpy 2.5.2)
appends KPSS and Granger cases after its existing ones (which regenerate unchanged) over AR series,
random walks, trends and white noise, including statsmodels' refusals and the p-value's clipping,
read from its own warning; `tests/engine/test_timeSeriesDiagnostics.ts` checks them.
`tests/engine/test_grangerKpss.ts` pins the issue's examples, the argument rules both ways, and
properties over seeded series (chi-square is rows·lags·F / df den; both tests unchanged by scaling
and shifting the series, far past the range squares hold; KPSS's p within the table's ends and
falling as the statistic rises).
