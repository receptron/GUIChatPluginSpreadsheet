# Survival analysis: KAPLANMEIER and LOGRANK.TEST (#1452)

Part of #1444.

## Goal

Durations where some subjects have not had the event yet (censored) need the Kaplan-Meier estimator,
not an average. Add, as statsmodels 0.15.0 computes them:

- `KAPLANMEIER(durations, events, [has_header], [part])`: `SurvfuncRight(time, status)`: each distinct
  event time with the number at risk, the events, the survival probability and its Greenwood standard
  error; part `"median"` answers `SurvfuncRight.quantile(0.5)`.
- `LOGRANK.TEST(durations, events, groups, [has_header])`: `survdiff(time, status, group)`: the
  log-rank chi-square and its p value that two or more groups have the same survival.

## Design

- **Reading**: each argument is a range or array read cell by cell in reading order, matched by
  position; they must hold as many cells (`#N/A` otherwise). has_header FALSE when left out; TRUE skips
  the first cell of each. A subject with a blank duration, event or group is left out. An error cell is
  the answer (the first in argument order). A duration must be a number at or above 0 (`#NUM!` below,
  text `#VALUE!`); an event is 0 or 1 (or FALSE/TRUE), anything else `#VALUE!`. Groups are any value,
  told apart exactly (1 and "1" are two groups).
- **KAPLANMEIER table** (part `"table"`, the default): header `time`, `at_risk`, `events`, `survival`,
  `std_err`, then a row per distinct event time in order. At risk at t counts every subject whose
  duration is t or later, so one censored at t is still at risk at t. survival is the product of
  `1 - d/n`; std_err is Greenwood's `S * sqrt(sum d / (n (n - d)))`, `#DIV/0!` once the curve reaches 0
  (statsmodels' NaN). No event at all is the header alone (survival stays 1).
- **Median** (part `"median"`): the first event time where survival is strictly below 0.5, as
  statsmodels' quantile; `#N/A` when the curve never goes below 0.5. The comparison is exact: where the
  curve sits on 0.5 exactly, statsmodels' answer depends on rounding in its log-sum; the exact rule is
  kept (fixture cases where they differ are marked with a note).
- **LOGRANK.TEST**: spills `chisq` and `pvalue` beside their names, as CHISQ.CONTINGENCY spills its
  statistics. statsmodels' computation: over every time where more than one subject is at risk, the
  observed minus expected events of each group but the first, and their covariance matrix;
  `chisq = (O-E)' V^-1 (O-E)` with one degree of freedom fewer than groups. A group never at risk at
  such a time carries nothing and makes V singular: statsmodels then raises or answers from rounding,
  depending on how the labels sort. Such a group is left out (degrees of freedom too), which is what
  survdiff answers on the other groups' subjects; the fixture marks the cases where survdiff on all
  groups differs. Fewer than two groups left, or a singular covariance (no event where two groups are
  at risk), is `#DIV/0!`.

Rules are pure in `survival-math.ts` (risk sets, estimator, median), `logrank-math.ts` and
`survival-subjects.ts` (cells to subjects, the table); arguments are read in `survival.ts`. Existing `decompose`/`solve` (matrix-math.ts) and `chiSquareUpper` are reused.

## Verification

- `tests/tools/generate_survival_reference.py` (`uv run`, statsmodels 0.15.0, numpy 2.5.2) draws
  samples with ties between events and censorings, fractions, no events, only events and a censored
  last time, two to four groups; `tests/engine/test_survivalReference.ts` compares at 1e-9.
- Unit tests both ways (issue example, every refusal, blanks, errors, has_header, boundaries) and a
  seeded property test (survival non-increasing in [0, 1], at-risk counts, log-rank chi-square invariant
  under relabelling the groups).
