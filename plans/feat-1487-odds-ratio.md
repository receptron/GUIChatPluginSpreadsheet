# feat: ODDSRATIO and RELATIVERISK with confidence intervals (#1487)

Part of #1480.

## Goal

FISHER.TEST answers only a p value. Add the effect sizes epidemiology and A/B reports quote beside it,
as scipy 1.18.1's `scipy.stats.contingency` answers them:

- `ODDSRATIO(table, [kind], [confidence_level], [alternative])` — `odds_ratio(table, kind=).confidence_interval(confidence_level, alternative)`.
  - `"conditional"` (default): the conditional MLE, the noncentrality of Fisher's noncentral hypergeometric law whose mean is the top-left count; interval from the same law's tails (Fisher's exact limits).
  - `"sample"`: a·d/(b·c) with Woolf's interval, normal on the log with se √(1/a+1/b+1/c+1/d).
- `RELATIVERISK(exposed_cases, exposed_total, control_cases, control_total, [confidence_level])` — `relative_risk(...)` with Katz's interval.

Both spill `statistic`, `low`, `high` as label / value rows.

## Design

- `odds-ratio-math.ts`: pure rules. The noncentral law is built from log weights by the ratio recurrence
  of consecutive hypergeometric probabilities, so large tables keep finite tails. Roots are found as
  scipy's `_solve` does (bracket by doubling / halving the odds ratio from 1), then bisected on the log.
- `odds-ratio.ts`: argument reading. The table is read as FISHER.TEST reads it (`countTable`, whole,
  2×2); words through `wordArg`; NaN cells `#DIV/0!` and infinite ends `#NUM!` through `statisticCell`
  (testResult.ts), as the test detail rows already do.
- Edge cases follow scipy: a row or column of zeros → NaN with interval [0, ∞); b·c = 0 → ∞; RR with no
  cases on a side → 0 / ∞ / NaN and its NaN ends.
- A conditional estimate over a very large support is `#NUM!` (cost bound, named constant).

## Verification

- `tests/tools/generate_odds_ratio_reference.py` (uv, scipy 1.18.1, seeded) writes
  `tests/engine/fixtures/odds-ratio-reference.json`; `tests/engine/test_oddsRatio.ts` compares within 1e-9.
- Argument errors, and seeded properties (`ODDS_RATIO_SEED`): low ≤ statistic ≤ high, the two-sided interval
  inside a wider confidence level's, and swapping rows inverts the sample odds ratio.
- New functions only: no existing call changes, so no old-vs-new harness is needed beyond the full suite.
