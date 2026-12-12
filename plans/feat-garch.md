# GARCH (#1602)

GARCH(p, q) with a constant mean and normal or Student-t errors, matched to the arch package 9.0.0's
`arch_model(returns, mean="Constant", vol="GARCH", p, q, dist).fit()`. arch is a ground truth for test values
only; the engine has no runtime dependency on it.

## Function

- `GARCH(returns, [p], [q], [dist], [horizon], [part])`
  - returns: one row or one column of numbers. arch's rescaling advice is not applied; the description says
    returns are best in percent.
  - p: a whole number from 1 to 10, 1 when left out. q: a whole number from 0 to 10, 1 when left out.
  - dist: `"normal"` (the default) or `"t"`.
  - horizon: a whole number from 1 to 10,000 (as ARIMA), 1 when left out.
  - part:
    - `"summary"` (the default): arch's parameter table (coef, robust std err, t, P>|t|, 95% interval) for
      mu, omega, alpha[i], beta[j] and nu, then the log-likelihood, AIC, BIC, the number of points and the
      persistence (the alphas and betas summed).
    - `"volatility"`: the conditional standard deviation of each point, along the series.
    - `"forecast"`: arch's analytic variance forecast for 1 … horizon steps ahead, under a horizon / variance header.

## Errors

- A blank or text inside the returns is `#VALUE!`; an error cell is itself.
- Fewer than 20 or more than 10,000 points (as ARIMA), or more parameters than points, is `#NUM!`.
- p, q outside their ranges or not whole is `#NUM!`; an unknown dist or part is `#VALUE!`.
- A search that does not converge, or passes a fixed work budget, is `#NUM!`.
- Persistence at or above 1: the search keeps alpha + beta below 1 (arch's SLSQP constraint), so the answer
  always comes; the persistence row shows how close to 1 it ended.

## Model (arch's)

- σ²ₜ = ω + Σ αᵢ ε²ₜ₋ᵢ + Σ βⱼ σ²ₜ₋ⱼ with εₜ = yₜ − μ. Lags before the first point are arch's backcast: the
  squared residuals about the sample mean over the first min(75, n), weighted by 0.94^i.
- Each σ²ₜ is held within arch's variance bounds (an exponentially smoothed variance ×/÷ 1e6, clipped as arch does).
- Student-t: arch's standardised t log-likelihood, ν in (2.05, 500).
- Start: arch's grid of α and α + β, the best normal likelihood; ν from the standardised residuals' kurtosis.
- Search: BFGS (quasi-newton-math.ts) over free reals that map onto arch's constraints (ω > 0, α, β ≥ 0,
  Σα + Σβ < 1, ν within its bounds), minimising the total negative log-likelihood.
- Covariance: arch's default "robust" sandwich, with statsmodels' approx_hess3 and approx_fprime steps.
- Forecast: arch's analytic forecast, future squared residuals replaced by their expected variance.

## Code

- `src/engine/functions/garch-math.ts`: data (backcast, variance bounds), the recursion, likelihoods, forecasts.
- `src/engine/functions/garch-fit-math.ts`: transforms, starting values, the fit.
- `src/engine/functions/sandwich-covariance-math.ts`: the robust covariance.
- `src/engine/functions/garch.ts`: argument rules, spills and registration.

## Verification

- `tests/tools/generate_garch_reference.py` (uv, numpy and arch pinned) writes
  `tests/engine/fixtures/garch-reference.json`: normal and t, (p, q) from (1, 0) to (2, 2), boundary optima
  included. Each fit is also re-run from its optimum to a tight tolerance.
- `tests/engine/test_garch.ts`:
  - the volatility, log-likelihood and forecasts at arch's own parameters, to rounding;
  - the engine's log-likelihood at its optimum against arch's tight one;
  - the robust standard errors at arch's parameters, within the finite-difference noise;
  - the argument rules, both ways;
  - generated properties.
