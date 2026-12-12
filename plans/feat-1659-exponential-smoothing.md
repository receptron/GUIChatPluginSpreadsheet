# ETS, HOLTWINTERS and THETA (#1659)

Part of #1675. Ground truth: statsmodels 0.15.0 (`tsa.exponential_smoothing.ets.ETSModel`,
`tsa.holtwinters.ExponentialSmoothing`, `tsa.forecasting.theta.ThetaModel`), scipy 1.18.1, numpy 2.5.2.
FORECAST.ETS and its files are not touched, so its answers stay the same.

## Functions

- `ETS(values, model, [period], [horizon], [part], [seed])`: the ETS state-space model, fitted by maximum likelihood as `ETSModel(...).fit()`.
  - `model` is the taxonomy code: error `A`/`M`, trend `N`/`A`/`Ad`/`M`/`Md`, seasonal `N`/`A`/`M` (for example `"ANN"`, `"AAdN"`, `"MAdM"`). Case is ignored.
  - `period` is needed when the seasonal part is not `N`, a whole number of at least 2.
  - `part` `"forecast"` (the default) spills `get_prediction(...).summary_frame()`'s `mean`, `pi_lower` and `pi_upper` for the next `horizon` points.
    - For ANN, AAN, AAdN, ANA, AAA and AAdA the bounds are statsmodels' closed forms ("exact").
    - For the other models statsmodels simulates 1000 paths. The engine draws them from numpy's `RandomState(seed)` (default seed 0), as `get_prediction(..., rng=np.random.RandomState(seed))` does, so the bounds equal statsmodels' quantiles for that seed.
  - `part` `"summary"` spills statsmodels' parameter names and values, then the log-likelihood, AIC, AICc and BIC.
- `HOLTWINTERS(values, [model], [period], [horizon], [part])`: `holtwinters.ExponentialSmoothing(...).fit()`, which minimises the sum of squared errors.
  - `model` is the trend and seasonal code, as in ETS without the error letter: `"NN"` (the default, simple exponential smoothing), `"AdN"` (Holt damped), `"AM"` and `"AdM"` (Holt-Winters multiplicative), and so on.
  - `part` `"forecast"` (the default) spills the forecasts under the header `forecast`. `"summary"` spills the parameters, then the SSE, AIC, AICc and BIC.
- `THETA(values, [period], [horizon], [theta], [part])`: `ThetaModel(values, period=...).fit()`.
  - With `period` left out there is no deseasonalising (`deseasonalize=False`). With it (a whole number of at least 2) statsmodels' seasonality test decides, and the method is multiplicative when every value is above 0.
  - `part` `"forecast"` (the default) spills `forecast` with `prediction_intervals`' `lower` and `upper`. `"summary"` spills `b0` and `alpha`.
  - `theta` defaults to 2 and must be at least 1.

## Rules

- **Reading**: the series is one row or one column of numbers, read as ARIMA reads it. A blank or #N/A point is #VALUE!, as these models have no missing-data handling.
- **Errors**:
  - A model code outside the taxonomy, or a damped code without a trend, is #VALUE!.
  - A multiplicative error, trend or seasonal part with a value at or below 0 is #NUM!.
  - A seasonal model with fewer than two full seasons is #NUM!. A model without a season needs a point more than its states.
  - A fit whose search does not converge to a finite objective is #NUM!. Every objective evaluation goes through the work meter.
- **ETS fit** (`ets-model-math.ts`, `ets-fit-math.ts`):
  - The smoothing recursions, the initial states (`_initialization_simple` below `10 + 2·(m//2)` points, `_initialization_heuristic` from there), statsmodels' start, bounds and the β\*/γ\* parameterisation, and the log-likelihood are ported as statsmodels states them.
  - **The search**: statsmodels' L-BFGS often stops short on these likelihoods, which have several local maxima. The engine runs its bounded quasi-Newton search from statsmodels' start and from the best points of a grid over the smoothing parameters, then keeps the highest log-likelihood.
- **Holt-Winters fit** (`holt-winters-math.ts`): `_predict`'s recursions and `to_restricted`'s mapping of α, β and γ.
  - The search starts from statsmodels' brute-force grid (`_setup_brute`) and its best points, then runs the same bounded search on the SSE.
  - The criteria are statsmodels' (`k = m·seasonal + 2·trend + 2 + damped`).
- **Theta** (`theta-math.ts`):
  - The seasonality test uses the existing `autocorrelation`, and the deseasonalising uses the existing `decomposition` (statsmodels' `seasonal_decompose`).
  - The drift is the least-squares slope.
  - α comes from statsmodels' state-space SES with a known initial level. Its concentrated likelihood is the SSE of the one-step errors, minimised over α by the existing bounded Brent search.
  - σ² comes from the existing ARIMA fit of (0,1,1) with a drift, which equals statsmodels' `SARIMAX(order=(0,1,1), trend="c")` for d = 1.
- **Simulation** (`ets-simulate-math.ts`): statsmodels' `simulate` recursion. The normal draws are numpy's legacy `standard_normal`, the polar method over `random_sample`, built on the existing `mt19937.ts`. The bounds are `np.quantile`'s linear interpolation.

## Ground truth and tests

- `tests/tools/generate_exponential_smoothing_reference.py` writes `tests/engine/fixtures/exponential-smoothing-reference.json`. The fixture covers every ETS class, Holt-Winters codes including Holt damped and Holt-Winters multiplicative, and THETA with and without a season.
- Pinned tightly at statsmodels' own parameters, without the optimiser:
  - log-likelihood or SSE, the criteria, fitted values and forecasts;
  - the exact bounds, and the simulated bounds for the fixture's seed;
  - the initial states and start parameters;
  - Theta's forecasts and intervals given its b0, α and σ².
- **The fit**, following the ARIMA and curve-fit precedent:
  - The engine's objective must be at least as good as statsmodels' defaults: its log-likelihood is not below theirs, and its SSE is not above theirs.
  - The generator also refines statsmodels' answer with a tight bounded search from its own optimum. Parameters and forecasts are compared, at a stated tolerance, only where the engine's and the refined optimum agree on the objective.
- Argument rules are tested both ways. Generated properties print their seed and rerun via `EXPSMOOTH_SEED`:
  - a constant-free series reproduces SES's closed form;
  - an exact multiplicative series is fitted with a near-zero error;
  - bounds bracket the mean;
  - the simulated draws are reproducible for a seed.
- README (Supported Functions plus prose) and registration in `src/engine/functions/index.ts`. The names stay out of the documented-functions guard lists. SYSTEM_PROMPT is frozen; its sentence goes on #1274.
