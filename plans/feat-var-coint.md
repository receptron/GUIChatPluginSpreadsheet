# VECTOR.AUTOREG (statsmodels' VAR), COINT.TEST and JOHANSEN.TEST (#1595)

Part of #1583. Vector autoregression with lag selection, forecasts and impulse responses, and the two
cointegration tests, matched to statsmodels 0.15.0. VAR is ordinary least squares equation by equation and
the tests are closed-form, so everything is matched tightly (no optimiser).

## Functions

- `VECTOR.AUTOREG(data, [lags], [trend], [horizon], [part], [has_header])`: statsmodels' `VAR(data).fit(lags, trend)`.
  The issue proposed the name `VAR`, but `VAR` is Excel's sample variance, already registered; the name
  follows the single-series `AUTOREG`.
  data is one column per series (at least two). lags is a whole number (1 when left out), or `"aic"` / `"bic"`
  to choose it as `fit(ic=…)` does: `select_order` over 0 … its default maximum (12·(n/100)^¼, at most what the
  rows allow), each order fitted over the same rows, with a constant whatever trend the fit then uses (as
  statsmodels does). trend `"c"` (default), `"n"`, `"ct"`, `"ctt"`. part:
  - `"coefficients"` (default): a block per equation, its header the equation's name then `coefficient`,
    `std. error`, `t-stat`, `prob`; a row per regressor (const, trend, trend**2, L1.y1 …) as statsmodels'
    summary (standard errors from the residual covariance with its degrees-of-freedom correction, p values
    from the normal distribution).
  - `"forecast"`: a header of the series' names, then a row per step, as `forecast(y[-p:], horizon)`.
  - `"irf"`: the orthogonalised impulse responses `irf(horizon).orth_irfs`, a row per period 0 … horizon,
    a column per impulse → response pair (impulse-major), headed `y1 -> y2` etc.
    Names come from the first row when has_header is TRUE, otherwise y1, y2, … as statsmodels.
- `COINT.TEST(y, x, [trend], [maxlag], [autolag])`: statsmodels' `coint(y, x, trend, maxlag=, autolag=)`, the
  Engle-Granger test: x one or more columns (up to five, MacKinnon's surfaces cover six series); spills the
  statistic, the p value and the 1%, 5% and 10% critical values beside their labels, as ADFULLER does. trend
  `"c"` (default), `"ct"`, `"ctt"`, `"n"` (no critical values, `#N/A`, as statsmodels gives NaN); autolag
  `"aic"` (default), `"bic"`, `"t-stat"`, `"none"`.
- `JOHANSEN.TEST(data, det_order, k_ar_diff)`: statsmodels' `coint_johansen`: a header and a row per rank
  r = 0 … k − 1: the eigenvalue, the trace statistic and its 90/95/99% critical values, the maximum-eigenvalue
  statistic and its critical values (MacKinnon, Haug and Michelis 1996, as statsmodels' tables).

## Errors

- A blank or text inside the data is `#VALUE!`; an error cell is itself. y and x of different lengths `#N/A`.
- VECTOR.AUTOREG with one series `#VALUE!`; lags not a whole number ≥ 0 `#NUM!`; too few rows for the lags × series
  (no residual degree of freedom) `#NUM!`; regressors that cannot be told apart, or a residual covariance that
  is not positive definite (needed for the impulse responses), `#NUM!`. statsmodels has no impulse responses
  for a VAR of no lags (it raises): `#NUM!`.
- COINT.TEST with more than five x columns `#NUM!`; y explained almost perfectly by x (statsmodels warns and
  reports −∞) `#NUM!`; maxlag outside ADFULLER's range `#NUM!`.
- JOHANSEN.TEST: det_order other than −1, 0, 1 `#NUM!`; k_ar_diff not a whole number ≥ 0 `#NUM!`; more than 12
  series (beyond the tables) `#NUM!`; too few rows, or singular moment matrices, `#NUM!`.
- horizon truncated to a whole number, 1 to 10,000 (`#NUM!` outside), as ARIMA's.
- A fit, lag search or Johansen regression whose least-squares work (rows × regressors² per design) passes a
  fixed budget is `#NUM!`, rather than holding the calculation.

## Code (src/engine/functions)

- `mackinnon-cointegration-math.ts`: MacKinnon's p-value and critical-value surfaces for N = 2 … 6
  (`mackinnon-math.ts` exports its surface helper; its N = 1 values are unchanged).
- `johansen-critical-math.ts`: the trace and maximum-eigenvalue tables.
- `vector-autoreg-math.ts`: the fit, lag selection, forecasts and impulse responses.
- `cointegration-math.ts`: the Engle-Granger and Johansen tests.
- `vector-autoreg.ts`: argument reading, layouts and registration.

## Verification

- `tests/tools/generate_vector_autoreg_reference.py` (uv; numpy 2.5.2, statsmodels 0.15.0) writes
  `tests/engine/fixtures/vector-autoreg-reference.json`: VECTOR.AUTOREG fits over 2–4 series, every trend, fixed lags and both
  criteria; COINT.TEST over one to five regressors, every trend and autolag; JOHANSEN.TEST over 2–12 series,
  every det_order and several k_ar_diff.
- `tests/engine/test_vectorAutoreg.ts`: every number against the fixture tightly, the argument rules both ways, and
  generated properties with a printed seed.
