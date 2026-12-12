# feat: returns and risk metrics (#1668)

Part of #1675.

## Goal

A family of risk metrics over a price or return series, none of them Excel or Sheets functions.
Each is defined as a pandas 3.1.2 / numpy 2.5.2 / scipy 1.18.1 formula and pinned to it at 1e-12:

| Function | Reads | pandas / numpy definition |
|---|---|---|
| `MAXDRAWDOWN(prices)` | prices | `(x / x.cummax() - 1).min()` (a fraction, never above 0) |
| `CAGR(prices, [periods_per_year])` | prices | `(x[-1] / x[0]) ** (periods_per_year / (n - 1)) - 1` |
| `VOLATILITY(returns, [periods_per_year])` | returns | `r.std(ddof=1) * sqrt(periods_per_year)` |
| `SHARPE(returns, [risk_free], [periods_per_year])` | returns | `mean(r - rf) / std(r - rf, ddof=1) * sqrt(periods_per_year)` |
| `SORTINO(returns, [target], [periods_per_year])` | returns | `mean(r - t) / sqrt(mean(min(r - t, 0)²)) * sqrt(periods_per_year)` |
| `VAR.HIST(returns, [confidence])` | returns | `np.quantile(r, 1 - confidence, method="linear")` |
| `VAR.PARAM(returns, [confidence])` | returns | `norm.ppf(1 - confidence, r.mean(), r.std(ddof=1))` |
| `CVAR(returns, [confidence], [method])` | returns | historical: `r[r <= VAR.HIST].mean()`; parametric: `μ − σ φ(Φ⁻¹(α)) / α`, α = 1 − confidence |
| `CAPM.BETA(returns, benchmark)` | returns | `cov(r, b, ddof=1) / var(b, ddof=1)` |

periods_per_year defaults to 1 (no annualisation), risk_free and target to 0 (per period), confidence to 0.95.

## Reuse

- Series read by `seriesArg` (time-series.ts): one row or column of numbers; a blank or text `#VALUE!`, an error cell that error.
- `quantile(values, q, "linear")` (quantile-math.ts) for VAR.HIST and CVAR.
- `sampleVariance` / `sampleStdev` (statistical-math.ts), `correctedSumOfProducts` / `deviationsFromMean` (centredDeviations.ts), `sampleMean`.
- `normalQuantile` / `normalDensity` (distribution-math.ts) for the parametric forms.
- `equivalentRate` (moreFinancialMath.ts, Excel's RRI) for CAGR.

## Names

- `VAR` is Excel's sample variance and `BETA` is already the beta function here, so the value-at-risk
  functions are `VAR.HIST`, `VAR.PARAM`, `CVAR`, and the market beta is `CAPM.BETA`.

## Errors

- A price ≤ 0 (MAXDRAWDOWN, CAGR) is `#NUM!`.
- A zero standard deviation (SHARPE, CAPM.BETA's benchmark) or zero downside deviation (SORTINO) is `#DIV/0!`; fewer than two returns where a sample standard deviation is needed, and fewer than two prices for CAGR, `#DIV/0!`.
- confidence outside (0, 1), periods_per_year ≤ 0: `#NUM!`. Another CVAR method `#VALUE!`. CAPM.BETA's two series of different lengths `#N/A`.

## Cross-checks (noted, not pinned)

quantstats 0.0.86 and empyrical-reloaded 0.7.3 are run by the generator on the same series; the
differences are conventions (quantstats' CVaR averages below the parametric VaR with a strict `<`;
empyrical's CVaR averages the lowest ⌊(n−1)α⌋+1 returns; both report VaR as a negative return as these do).

## Files

- `src/engine/functions/risk-metrics-math.ts` — pure rules.
- `src/engine/functions/risk-metrics.ts` — argument reading and registration.
- `tests/tools/generate_risk_metrics_reference.py` → `tests/engine/fixtures/risk-metrics-reference.json`.
- `tests/engine/test_riskMetrics.ts` — fixture, argument rules both ways, seeded properties (`RISK_METRICS_SEED`).
