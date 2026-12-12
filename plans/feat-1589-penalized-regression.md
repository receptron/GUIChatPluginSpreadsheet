# Ridge, lasso and elastic net (#1589)

Part of #1583; reopens the declines in #1397 and #1444 (the user approved reopening them on 2026-12-12).

OLS on many correlated predictors, or more predictors than rows, answers a pseudo-inverse fit; nothing
penalises the coefficients, traces them over the penalty, or picks the penalty by cross-validation.

## Functions

- `RIDGE(known_y, known_x, alpha, [standardize], [has_header])`: scikit-learn's `Ridge` scale,
  ‖y − Xw − b‖² + alpha·‖w‖², closed form on the centred data.
- `LASSO(known_y, known_x, alpha, [standardize], [has_header])` and
  `ELASTICNET(known_y, known_x, alpha, l1_ratio, [standardize], [has_header])`: scikit-learn's `Lasso` /
  `ElasticNet` scale, 1/(2n)·‖y − Xw − b‖² + alpha·l1_ratio·‖w‖₁ + alpha·(1 − l1_ratio)/2·‖w‖², by cyclic
  coordinate descent on the centred data until scikit-learn's duality gap is a negligible share of y's spread;
  not settling within a bound on sweeps and on total work is `#NUM!`. l1_ratio 0 is solved as ridge with n·alpha.
  This is statsmodels' `fit_regularized(method="elastic_net")` objective exactly (its L1_wt = l1_ratio) on
  centred data; RIDGE's alpha is statsmodels' alpha × n with L1_wt = 0.
- Each spills two columns: a label and a value, the intercept first (not penalised), then one row per x
  column (named from the header when has_header is TRUE), then R² and the count of non-zero coefficients.
- standardize (FALSE by default, as scikit-learn's estimators have it): TRUE fits on each x column divided by
  its population standard deviation (scikit-learn's `StandardScaler`) and reports the coefficients back on the
  data's scale; a constant column then takes no penalty and is reported as 0.
- `ELASTICNET.PATH(known_y, known_x, l1_ratio, [n_alphas])`: scikit-learn's `enet_path` grid,
  alpha_max = max|Xcᵀyc| / (n·l1_ratio) down to alpha_max·1e-3 on a log scale, n_alphas (100) of them; spills
  a header row and a row per alpha (alpha, intercept, coefficients), largest alpha first.
- `ELASTICNET.CV(known_y, known_x, l1_ratio, [folds], [seed])`: `ElasticNetCV(l1_ratio, cv=KFold(folds,
  shuffle=True, random_state=seed))` on that grid: the alpha with the least mean squared error over the folds.
  The fold order is SAMPLE's seeded permutation (numpy's `RandomState(seed).permutation`, the shuffle `KFold`
  draws), so the folds match scikit-learn's; folds 5 and seed 0 when left out.

## Rows and errors

- Rows are read as OLS reads them (`olsData` / `regressionData`): known_x left out is not allowed here
  (a penalty needs predictors), a cell that is not a number is `#VALUE!`, shapes as LINEST.
- alpha < 0 is `#NUM!`; alpha = 0 answers OLS's coefficients (LINEST's least squares, a collinear column
  left out as 0). l1_ratio outside [0, 1] is `#NUM!`; ELASTICNET.PATH and .CV need l1_ratio > 0 (scikit-learn
  cannot build the grid at 0): `#NUM!`. folds below 2 or above the rows, n_alphas below 1: `#NUM!`.

## Code (pure rules in their own files under src/engine/functions)

- `penalized-regression-math.ts`: centring, scaling, ridge closed form, coordinate descent, R².
- `elastic-net-path-math.ts`: alpha grid, path, k-fold cross-validation.
- `penalized-regression.ts`: argument reading and registration.

## Verification

- `tests/tools/generate_penalized_reference.py` (uv; scikit-learn 1.10.0, statsmodels 0.15.0 pinned):
  sklearn `Ridge`, `Lasso`, `ElasticNet` with tol tight and max_iter large, `StandardScaler` pipelines for
  standardize, `enet_path`, `ElasticNetCV`; statsmodels `fit_regularized` on centred data through the
  conversion.
- Tests pin the objective at the answer (never above scikit-learn's or statsmodels' at their optimum) and the
  coefficients to a stated tolerance only where the optimum is unique (not for more columns than rows);
  statsmodels' elastic net is compared by objective, its ridge by coefficients; alpha = 0 equals OLS; CV's
  chosen alpha exactly.
- Argument rules both ways; generated properties with a printed seed (the objective at the answer no worse
  than at nearby points, the KKT conditions, ridge shrinking the norm as alpha grows, path monotone in its
  non-zero count at its ends).
