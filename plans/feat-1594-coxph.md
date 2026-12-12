# COXPH and COXPH.PREDICT (#1594)

Part of #1583. Ground truth: statsmodels 0.15.0, `PHReg`.

## Functions

- `COXPH(durations, events, covariates, [ties], [has_header], [strata])`: Cox proportional hazards regression.
  - Output: per covariate the coefficient, hazard ratio, standard error, z, p and the 95% interval for the hazard ratio. Then the log partial likelihood, LL-Null (statsmodels' `loglike` at zero), the LR chi² and p-value, the observations and the events.
  - `ties`: `"breslow"` (default) or `"efron"`. `strata`: a column of labels, each stratum its own baseline.
- `COXPH.PREDICT(durations, events, covariates, new_covariates, [part])`: Breslow ties, no strata.
  - `"hazard_ratio"` (default): e^(x·β), as `predict(pred_type="hr")`. statsmodels does not centre it, so it is relative to x = 0, not to the mean the issue suggested.
  - `"survival"`: a header `time` and the rows' numbers, then exp(−H₀(t)·e^(x·β)) at each event time, with H₀ from statsmodels' `baseline_cumulative_hazard`. That is Breslow's estimate summed over the event times before t, so it is 1 at the first event time.

## Rules

- **Reading** (`cox-subjects.ts`): durations and events as KAPLANMEIER reads them, sharing its helpers in `survival-subjects.ts`.
  - covariates is a row of numbers per subject; a row with any blank cell is left out.
  - Columns of different lengths are #N/A; the first error cell is the answer; a covariate that is not a number is #VALUE!.
- **Fit** (`cox-math.ts`): Newton's method from zero through `newton-math.ts`, as statsmodels.
  - The partial likelihood for Breslow or Efron ties is summed over strata. The risk-set sums are kept relative to the highest η added so far, so no weight overflows and the largest never underflows.
  - The survival curve forms each term of H₀(t)·e^(x·β) in logarithms, so a covariate far from zero neither overflows nor underflows it. A hazard ratio that overflows is #DIV/0!.
  - Covariates are centred first. That leaves β and the likelihood unchanged and keeps the information's subtraction from cancelling.
- **Errors**:
  - No event is #DIV/0! (statsmodels raises).
  - Separation is #NUM!: a covariate's information falls below a small share of its second moment, so its coefficient is running off to infinity. statsmodels returns wherever it stopped. The same is true when Newton does not settle.
  - An unknown `ties` or `part` is #VALUE!.

## Ground truth and tests

- `tests/tools/generate_cox_reference.py` writes `tests/engine/fixtures/cox-reference.json`.
  - Cases: Breslow and Efron, with and without strata, with rounded durations so that event times tie.
  - For single-stratum Breslow cases it also records hazard ratios and survival curves at new points.
- `tests/engine/test_cox.ts` covers:
  - the reference cases;
  - the argument rules both ways, and the pure reader;
  - generated properties with a printed seed (`COX_SEED`): shifting a covariate leaves the fit unchanged, and scaling it scales its coefficient inversely.
