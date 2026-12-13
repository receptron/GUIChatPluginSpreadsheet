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
  - A seasonal model with fewer than two full seasons is #NUM!. Without a season, a model needs 3 points with a trend and 2 without (an engine rule; statsmodels has none). A series past ARIMA's point limit is #NUM! too (`enoughPoints`).
  - Simulated bounds cover at most a fixed number of steps (`MAX_SIMULATED_HORIZON`); past it ETS's forecast is #NUM!. Closed-form bounds take ARIMA's horizon limit.
  - A fit whose every search runs out of evaluations, or ends at no finite objective, is #NUM!. Every objective evaluation goes through the work meter.
- **ETS fit** (`ets-model-math.ts`, `ets-fit-math.ts`):
  - The smoothing recursions, the initial states (`_initialization_simple` below `10 + 2·(m//2)` points, `_initialization_heuristic` from there), statsmodels' start, bounds and the β\*/γ\* parameterisation, and the log-likelihood are ported as statsmodels states them.
  - **The search** (`multistart-math.ts`): statsmodels' L-BFGS often stops short on these likelihoods, which have several local maxima. The engine runs its bounded quasi-Newton search from statsmodels' start and from the best points of a grid over the smoothing parameters, then keeps the highest log-likelihood. A work budget, counted in points stepped through, bounds the further searches: the first always runs, and a long series keeps the best of those made within the budget.
  - statsmodels' `start_params` runs `_start_params` twice, so the seasonal start is normalised by its last factor while the level keeps its unadjusted value; the engine starts where statsmodels does.
  - The recursions keep the seasons in a ring rather than shifting a list each step.
- **Holt-Winters fit** (`holt-winters-math.ts`): `_predict`'s recursions and `to_restricted`'s mapping of α, β and γ.
  - The search starts from statsmodels' brute-force grid (`_setup_brute`) and its best points, then runs the same bounded search on the SSE (`holt-winters-fit-math.ts`).
  - Two statsmodels habits are kept, since they shape its answers: forecasts from step m − 1 on reuse the seasons from point n − 1 onward, and the reported initial trend is dampen(b₀)/φ, from which the forecasts are rerun.
  - The criteria are statsmodels' (`k = m·seasonal + 2·trend + 2 + damped`).
- **Theta** (`theta-math.ts`):
  - The seasonality test uses the existing `autocorrelation`, and the deseasonalising uses the existing `decomposition` (statsmodels' `seasonal_decompose`).
  - The drift is the least-squares slope.
  - α comes from statsmodels' state-space SES with a known initial level. Its concentrated likelihood is the SSE of the one-step errors, minimised over α by the existing bounded Brent search.
  - σ² comes from the existing ARIMA fit of (0,1,1) with a drift, which equals statsmodels' `SARIMAX(order=(0,1,1), trend="c")` for d = 1.
- **Simulation** (`ets-simulate-math.ts`, `ets-forecast-math.ts`): statsmodels' `simulate` recursion. The normal draws are numpy's legacy `standard_normal`, the polar method over `random_sample` (`legacy-normal-math.ts`), built on the existing `mt19937.ts`. The bounds are `np.quantile`'s linear interpolation; a NaN path gives a NaN bound, as numpy does, shown as #NUM!.
- **Initial states** (`exp-smoothing-init-math.ts`) are shared by ETS and Holt-Winters; the heuristic reuses the existing `centredAverage`.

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
- numpy's legacy normal draws are pinned against `RandomState(seed).standard_normal` for a few seeds.
- Argument rules are tested both ways (`test_exponentialSmoothingRules.ts`). Generated properties print their seed and rerun via `EXPSMOOTH_SEED`:
  - a series walked in two pieces gives the same path and end state as in one;
  - with σ = 0 the simulation gives the point forecasts, and the error type leaves the recursions alone;
  - closed-form bounds bracket the mean;
  - a fit is no worse than statsmodels' start (ETS) and its SSE is the path's (Holt-Winters);
  - the draws are reproducible for a seed;
  - THETA with theta 1 forecasts the seasoned SES level.
- README (Supported Functions plus prose) and registration in `src/engine/functions/index.ts`. The names stay out of the documented-functions guard lists. SYSTEM_PROMPT is frozen; its sentence goes on #1274.
