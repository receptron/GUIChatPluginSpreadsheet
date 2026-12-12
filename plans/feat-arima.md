# ARIMA and SARIMAX through a state-space model and the Kalman filter (#1588)

Part of #1583; reopens the declines in #1397 and #1444 (the user approved reopening them on 2026-12-12).

Those declines said a maximum-likelihood ARIMA is hard to match to statsmodels to many digits. The answer
here: everything that does not involve the optimiser is matched to near machine precision (the Kalman filter,
the likelihood, the forecasts and their standard errors, the residuals, the smoothed state, all at
statsmodels' own fitted parameters), and the fit itself is pinned through its objective: the log-likelihood
at the engine's optimum is never below statsmodels' and is within a tight relative tolerance of it, and the
parameters are within a stated looser tolerance.

## Functions

- `ARIMA(values, order, [seasonal_order], [horizon], [exog], [future_exog], [trend], [part])`: statsmodels'
  `ARIMA(values, exog, order, seasonal_order, trend).fit()`. order `{p,d,q}`, seasonal_order `{P,D,Q,s}`.
  part `"summary"` (default) spills statsmodels' parameter table (coef, std err, z, P>|z|, 95% interval; the
  "opg" covariance statsmodels uses by default) and then the log-likelihood, AIC, BIC, HQIC and the number of
  points; `"forecast"` spills `get_forecast(horizon).summary_frame()` (mean, mean_se, 95% bounds);
  `"residuals"` spills the one-step forecast errors along the series.
- `ARIMA.FILTER(values, order, params, [seasonal_order], [horizon], [trend])`: the forecast table at given
  parameters in the summary's order, with no optimiser (statsmodels' `filter(params)`).
- `STATESPACE.LEVEL(values, [trend], [part], [horizon])`: `UnobservedComponents(values, "local level")`, or
  `"local linear trend"` with trend TRUE. part `"level"` (default) spills the smoothed level (and slope) per
  point, which fills missing points; `"forecast"` and `"summary"` as ARIMA.

## Model (statsmodels' SARIMAX state space, reproduced)

- Differencing kept in the state (`simple_differencing=False`), the seasonal and ordinary AR and MA
  polynomials multiplied out into Harvey's companion form, regressors (trend columns first) in the
  observation intercept (`mle_regression`).
- Start: the differencing states approximately diffuse (variance 1e6) and their points left out of the
  likelihood (`loglikelihood_burn`); the ARMA states at their stationary covariance (discrete Lyapunov
  equation, solved by doubling).
- Parameters searched over free reals mapped to stationary AR and invertible MA by statsmodels' transform
  (`constrain_stationary_univariate`), sigma2 as a square; starting values are statsmodels' `start_params`
  (conditional sum of squares), ported.
- Optimiser: BFGS with central-difference gradients on the mean negative log-likelihood. Not converging
  (gradient left above a stated bound) is `#NUM!`.

## Arguments and errors

- A blank or `#N/A` point is missing; the filter steps over it as statsmodels steps over NaN. Text that is not
  a number is `#VALUE!`; another error is itself.
- An order that is not three (four) whole non-negative numbers: wrong count `#VALUE!`, fraction or negative
  `#NUM!`; a seasonal term with s below 2 `#NUM!`.
- trend `"n"`, `"c"`, `"t"`, `"ct"`; default `"c"` without integration, `"n"` with it, as statsmodels; a
  trend term of lower order than d + D (which differencing would remove, and statsmodels refuses) `#NUM!`.
- Fewer known points than d + D·s + p + q + P·s + Q·s + 1 + regressors `#NUM!`.
- More than a stated number of states (which bounds s) or points `#NUM!`.
- A horizon below 1 or above a stated number of steps `#NUM!`, refused before any row is built.
- A fit whose search would pass a stated work budget (points × states² per likelihood evaluation, summed)
  stops unconverged, so `#NUM!`, rather than holding the calculation.
- exog one row per point; future_exog one row per forecast step with the same columns; a forecast of a model
  with exog but no future_exog `#VALUE!`.
- ARIMA.FILTER: a parameter list of the wrong length `#VALUE!`; a negative sigma2 or a non-stationary AR part
  `#NUM!`.

## Code (pure rules in their own files under src/engine/functions)

- `kalman-filter-math.ts`, `kalman-smoother-math.ts`, `lyapunov-math.ts`: the filter, smoother and
  stationary start, generic over a state-space model.
- `stationary-transform-math.ts`, `quasi-newton-math.ts`, `score-covariance-math.ts`: the transform, the
  optimiser and the OPG covariance.
- `arima-model-math.ts`, `arima-start-math.ts`, `arima-fit-math.ts`, `arima-args-math.ts`,
  `arima-table-math.ts`: the SARIMAX model, its start, fit, argument rules and tables.
- `statespace-level-math.ts`: the local level / local linear trend model.
- `arima.ts`, `statespace-level.ts`: argument reading and registration.

## Verification

- `tests/tools/generate_arima_reference.py` (uv; numpy 2.5.2, statsmodels 0.15.0 pinned) writes
  `tests/engine/fixtures/arima-reference.json`: ARIMA fits over non-seasonal and seasonal orders, every trend,
  exog and missing points; local level and local linear trend fits.
- `tests/engine/test_arima.ts`: at statsmodels' parameters, the log-likelihood, forecasts, standard errors,
  residuals and smoothed states tightly; statsmodels' starting parameters; the fit's log-likelihood never
  below statsmodels' and within a tight tolerance, parameters and standard errors within looser stated ones;
  the argument rules both ways; generated properties with a printed seed (transform round trip, a filter
  with no differencing whose likelihood is the one from a direct Gaussian density, forecasts of a white noise
  model).
