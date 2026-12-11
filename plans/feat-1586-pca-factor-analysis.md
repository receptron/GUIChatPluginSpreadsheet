# PCA and FACTOR.ANALYSIS (#1586)

Part of #1583; reopens the decline in #158 (the user approved reopening it on 2026-12-12).

Today an agent assembles a PCA by hand from `MEIGEN(CORRMATRIX(…))`: it reverses the ascending order,
computes the ratios, centres and scales the data and multiplies it out. There is no factor analysis.

## Functions

- `PCA(data, [n_components], [standardize], [part], [has_header])`
  - standardize TRUE (the default) works on the correlation matrix: each column centred and divided by its
    sample standard deviation. FALSE works on the sample covariance matrix (centred only).
  - part `"summary"` (the default): a header row, then a row per component, `PC1` …: its eigenvalue, its
    share of the total variance (of every component, not only those kept) and the running share.
  - part `"loadings"`: variables × components, each column a unit eigenvector (sklearn's `components_`
    transposed, statsmodels' `loadings`).
  - part `"scores"`: rows × components, the centred (and scaled) data times the loadings, aligned with the
    data's rows; a row left out answers blank.
  - n_components (truncated) defaults to min(complete rows, columns).
- `FACTOR.ANALYSIS(data, n_factors, [rotation], [part], [has_header])`
  - Principal-axis factoring of the correlation matrix as statsmodels' `Factor(method="pa", smc=True)`:
    squared multiple correlations as the first communalities, then the reduced matrix's leading
    eigenvectors scaled by the square roots of their eigenvalues, repeated until the communalities move
    less than statsmodels' tolerance.
  - rotation `"varimax"` (the default, orthomax with gamma 1, no Kaiser normalisation, as statsmodels'
    `rotate_factors`), `"promax"` (statsmodels' `promax` with power 2: a Procrustes fit towards the
    varimax target, columns normalised) or `"none"`.
  - part `"loadings"` (the default) variables × factors, `"communality"` and `"uniqueness"` a column per
    variable (from the fit, before rotation, as statsmodels keeps them).
- With has_header TRUE the first row names the columns: loadings and the communality columns are written
  with those names beside them and a header row (`PC1` …, `F1` …, `communality`, `uniqueness`); scores get
  a header row of component names, so they stay aligned with the data.

## Signs and order

- Components are in descending eigenvalue order; factors in extraction order (rotation does not reorder
  them, as in statsmodels).
- Each component's and factor's column is turned so that its entry of largest magnitude is positive (the
  existing `withLeadingPositive`, MSVD's convention); scores turn with their component. The references are
  compared up to a sign per column.

## Rows and errors

- Listwise deletion: a row holding a blank, text or a logical in any column is left out (shared reader
  `completeRows.ts`, which the clustering functions of #1587 will reuse). An error cell is the answer.
- Fewer than two complete rows: `#DIV/0!`. A constant column under standardize (always, for the factor
  analysis): `#DIV/0!`.
- n_components below 1 or above min(rows, columns): `#NUM!`. n_factors below 1 or above the correlation
  matrix's rank: `#NUM!`. A singular correlation matrix (no squared multiple correlations): `#NUM!`.
- Principal-axis factoring that has not settled within its iteration bound, fewer positive eigenvalues
  than factors, or a varimax that does not settle: `#NUM!`.
- An unknown part or rotation: `#VALUE!`.

## Code (all pure rules in their own files, inside src/engine)

- `completeRows.ts`: the listwise reader and the alignment of per-row answers back onto the data's rows.
- `pca-math.ts`: centring and scaling, the dispersion matrix, components in descending order, the three
  parts.
- `factor-analysis-math.ts`: squared multiple correlations and the principal-axis iteration.
- `factor-rotation-math.ts`: varimax (the SVD iteration of Kaiser's criterion) and promax.
- `multivariate.ts`: argument reading and registration (Statistical, spills).

## Verification

- `tests/tools/generate_multivariate_reference.py` (uv, scikit-learn 1.10.0 and statsmodels 0.15.0 pinned)
  writes `tests/engine/fixtures/multivariate-reference.json`.
  - PCA: sklearn `PCA` fitted on the centred data (scaled by the sample standard deviation when
    standardizing): `explained_variance_`, `explained_variance_ratio_`, `components_` and `transform`;
    statsmodels `PCA(standardize, demean=True, normalize=False)` as the cross-check of the loadings and the
    ratios.
  - Factor analysis: statsmodels `Factor(…, method="pa").fit(maxiter=…)` with an iteration bound large
    enough that it converges, then `rotate("varimax")` and `rotate("promax")`.
- The tests pin the objective at the optimum and the parameters to a stated tolerance: the eigenvalues and
  ratios tightly; loadings and scores up to a sign per column; the factor loadings by the communalities
  (the fit's objective) tightly and the rotated loadings to a looser stated tolerance, with the engine's
  varimax criterion no worse than statsmodels'.
- Rules tested both ways (normal and abnormal arguments), and generated properties with a printed seed:
  loadings orthonormal, ratios summing to one over all components, scores' sample variance equal to the
  eigenvalue, varimax leaving the communalities unchanged.
- sklearn's `FactorAnalysis` fits by maximum likelihood, a different estimator from principal axes, so it is
  not pinned.
