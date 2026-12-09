# Time-series diagnostics: PACF, CCF, ADFULLER (#1235)

Only AUTOCORREL at one lag exists. Three functions Excel and Google Sheets do not have (checked
against both official lists), each as statsmodels computes it.

## Functions

- `PACF(values, [nlags], [method])`: statsmodels `pacf`. Spills lags 0..nlags along the series.
  Methods `"ywadjusted"` (default; `"yw"`), `"ywmle"` (`"ywm"`): the last coefficient of each
  order's Yule-Walker system, by the Levinson-Durbin recursion over the autocovariances divided by
  n − k or n; `"ols"`: xₜ on a constant and its k lags (statsmodels' efficient OLS), via LINEST's
  `fitRegression`. nlags defaults to statsmodels' min(10·log₁₀ n, n/2 − 1), at least 1; it must be
  whole, 1..n/2.
- `CCF(x, y, [nlags], [adjusted])`: statsmodels `ccf`: corr(xₜ₊ₖ, yₜ) for k = 0..nlags − 1 (all
  n when left out), covariance over n − k (adjusted, the default) or n, divided by both population
  standard deviations. Series of different lengths: #N/A.
- `ADFULLER(values, [maxlag], [regression], [autolag])`: statsmodels `adfuller`. Spills a label
  and value per row: statistic, p-value, lags used, observations, 1%/5%/10% critical values.
  regression `"c"` (default), `"ct"`, `"ctt"`, `"n"`; autolag `"aic"` (default), `"bic"`,
  `"t-stat"`, `"none"`. maxlag defaults to Schwert's 12·(n/100)^¼ capped at n/2 − terms − 1.
  Lag selection fits every candidate over the rows the most lags leave, then refits the chosen
  one over all its rows, as statsmodels does. One deliberate difference: a lag that leaves no
  residual degree of freedom (only `"n"` at maxlag n/2 − 1 on an even-length series) is #NUM!
  with `"none"`, and an autolag search skips it. statsmodels reports a t of 0 there, and its AIC
  of −∞ picks that lag every time.
- MacKinnon: the p value (MacKinnon 1994) and critical values (MacKinnon 2010) for N = 1 are
  copied from the published coefficients statsmodels holds, scaled as statsmodels scales them, so
  they reproduce exactly (mackinnon-math.ts).

## Errors

Series read as AUTOCORREL reads them (blank or text #VALUE!, error cell its error). A series that
never varies: #DIV/0! (statsmodels raises or answers NaN). Lags out of range or not whole: #NUM!.
Unknown word: #VALUE!. A singular Yule-Walker system (and each lag after it), OLS lags that
cannot be told apart, or an ADF regression with a collinear column or no residual spread: #NUM!,
where statsmodels falls back to a pseudo-inverse.

Every statistic is invariant to scaling the series, so data far from 1 is first scaled by a power
of two (pairScale.ts), which is exact.

## Verification

- `tests/tools/generate_time_series_diagnostics_reference.py` (statsmodels 0.15.0) writes
  `tests/engine/fixtures/time-series-diagnostics-reference.json`: PACF for each method and default
  nlags, CCF adjusted and not, ADFULLER for each regression and autolag with default and given
  maxlag (p clipped at both ends included), and mackinnonp / mackinnoncrit at chosen points.
- `tests/engine/test_timeSeriesDiagnostics.ts`: the fixture, argument rules both ways, and
  generated series (printed seed) against references written in the test: Yule-Walker systems
  solved directly, OLS by the normal equations, CCF of a series with itself against AUTOCORREL, the
  ADF statistic against the normal-equation t, scale and shift invariance, and the MacKinnon p
  never falling as the statistic rises.
- Docs: README Statistical list and Time series section. SYSTEM_PROMPT is left alone (feature PRs
  no longer edit it, #1274); the sentence proposed for it is on #1274.
