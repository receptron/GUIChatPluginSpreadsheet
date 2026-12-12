# Cluster-robust and HAC standard errors for OLS and WLS (#1649)

OLS's `cov_type` reads nonrobust and HC0–HC3; WLS has no `cov_type`. Grouped and time-series data
need clustered and HAC (Newey-West) errors.

## Behaviour

- `OLS(known_y, [known_x], [const], [has_header], [cov_type], [cov_arg])`
- `WLS(known_y, [known_x], weights, [const], [has_header], [summary], [cov_type], [cov_arg])` — WLS gains
  the whole `cov_type` list (nonrobust, HC0–HC3, cluster, HAC), computed on the whitened fit as
  statsmodels' WLS does.
- `cov_type` words, any case:
  - `"cluster"`: `cov_arg` is the group column, laid out as known_y (header dropped with has_header).
    statsmodels `fit(cov_type="cluster", cov_kwds={"groups": g})` with its default corrections: the
    sandwich of the per-group score sums times G/(G−1)·(n−1)/(n−k).
  - `"hac:L"`: Bartlett-kernel HAC with maxlags L, as `fit(cov_type="HAC", cov_kwds={"maxlags": L})`.
    `cov_arg` is `use_correction` (FALSE by default, as statsmodels): TRUE multiplies by n/(n−k).
- Inference for cluster and HAC follows statsmodels' `fit(cov_type=…)` default `use_t=False`: z and its
  normal p and interval, header `z` / `P>|z|`. The Wald F's p uses F(q, G−1) for cluster
  (statsmodels' `df_correction`) and F(q, n−k) for HAC. HC0–HC3 keep the t inference they have today.
- Errors: one cluster `#DIV/0!`; a group range of another shape than known_y `#N/A`; a group cell that
  is an error is that error, an empty one `#VALUE!`; cluster without groups `#VALUE!`; `hac` without a
  lag, or a lag that is not a whole number, `#VALUE!`; maxlags negative or ≥ n `#NUM!`; `cov_arg`
  given with a type that takes none `#VALUE!`.

## Design

- `covariance-spec-math.ts` (pure): reads the cov_type word into a spec.
- `cluster-hac-covariance-math.ts` (pure): scores in LINEST's orthogonal basis, the cluster and HAC
  middles, their corrections; reuses `orthogonalise`, `unitUpperInverse` and the sandwich of
  `robust-covariance-math.ts`. The HC path is left unchanged.
- `robustLinestTable` takes the covariance as a function so the same table code serves every type and
  the WLS constant column (√w).
- `OlsFit` gains an optional inference record (z, F denominator df) that `olsSummary` reads.

## Verification

- Fixture from `tests/tools/generate_cluster_hac_reference.py` (statsmodels 0.15.0, numpy 2.5.2,
  scipy 1.18.1): OLS and WLS, cluster and HAC (both corrections), with and without a constant, a
  collinear column, headers; params, bse, z, p, interval and the Wald F and p to 1e-9.
- Pure-function tests both ways; property tests with a printed seed: cluster with every observation
  its own group equals HC1 (the corrections multiply to n/(n−k)); HAC with maxlags 0 equals HC0, and
  with the correction HC1.
