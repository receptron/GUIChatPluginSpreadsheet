# IV2SLS and PANELOLS (#1658)

Two estimators statsmodels and linearmodels users reach for and the engine lacks: two-stage least
squares for an endogenous regressor, and the within (fixed-effects) estimator for panels.

## Behaviour (ground truth: linearmodels 7.1 at its defaults)

- `IV2SLS(known_y, [exog], endog, instruments, [const], [has_header], [cov_type], [groups])`:
  `IV2SLS(y, [const, exog], endog, instruments).fit(cov_type=…)` with linearmodels' default
  `debiased=False`. `const` (TRUE when left out) puts a constant first. cov_type `"unadjusted"`
  (default, σ² = e'e/n), `"robust"` (the sandwich without a df scale) or `"clustered"` with a group
  column (no small-sample scale). Inference by z; the Wald statistic of every coefficient but the
  constant against χ²(q), as linearmodels' `f_statistic`.
- `PANELOLS(known_y, known_x, entity, [time], [entity_effects], [time_effects], [has_header], [cov_type], [groups])`:
  `PanelOLS(y, X, entity_effects=…, time_effects=…).fit(cov_type=…)` with its default `debiased=True`.
  No constant is added (linearmodels adds none). entity_effects TRUE and time_effects FALSE when left
  out. cov_type `"unadjusted"` (default), `"robust"`, or `"clustered"` with an optional group column
  that defaults to the entity column (`cluster_entity=True`). The effects' degrees of freedom are
  counted as linearmodels' `auto_df` counts them (not when one effect is nested in the clusters).
  Inference by t over the residual degrees of freedom; F the robust Wald F, as `f_statistic_robust`.
- Errors: fewer instruments than endogenous regressors `#VALUE!` (under-identified); a regressor or
  instrument collinear with the others `#NUM!` (linearmodels refuses a rank-deficient design); a
  regressor the effects absorb `#NUM!` (linearmodels' AbsorbingEffectError with `check_rank`); ranges
  of different heights `#N/A`; a cell that is not a number `#VALUE!`; a blank entity, time or group
  label `#VALUE!`, an error label that error; one cluster `#DIV/0!`; time effects without a time column
  `#VALUE!`; no residual degrees of freedom `#NUM!`.

## Design

- Pure files: `iv2sls-math.ts` (stage one by projection on the instruments' orthogonal basis, stage
  two, the covariances), `panel-within-math.ts` (demeaning by entity, time dummies projected out for
  the second effect, the effects' rank and the absorption check), `panel-ols-math.ts` (the fit and its
  covariances), `econometric-table-math.ts` (the shared summary layout). The cluster sums reuse
  `scoreCovariance` from #1649, with its correction made optional.
- Argument reading in `iv2sls.ts` / `panel-ols.ts`.

## Verification

- Fixture from `tests/tools/generate_iv_panel_reference.py` (linearmodels 7.1, statsmodels 0.15.0,
  numpy 2.5.2, scipy 1.18.1, pandas): params, standard errors, statistics, p, intervals, R², the Wald /
  F statistic and its p for every cov_type, balanced and unbalanced panels, one-way and two-way effects,
  no constant, headers. statsmodels OLS on demeaned data cross-checks the panel point estimates.
- Argument and error rules both ways; property tests with a printed seed (an exactly identified IV
  with instruments = regressors is OLS; adding a constant to y within an entity leaves the entity-
  effects slopes unchanged; relabelling entities changes nothing).
