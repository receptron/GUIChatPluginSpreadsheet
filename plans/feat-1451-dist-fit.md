# DIST.FIT and the one-sample Kolmogorov-Smirnov test (#1451)

Part of #1444.

## What

- `DIST.FIT(data, dist, [loc])`: maximum-likelihood parameters of "norm", "lognorm", "expon", "gamma"
  or "weibull_min", as `scipy.stats.<dist>.fit`, spilled as a two-column table: scipy's parameter tuple
  in its order (shape, then `loc`, then `scale`), then `loglik` (the sum of `logpdf`) and `aic`
  (2k − 2·loglik, k the parameters fitted; a fixed `loc` is not counted).
  - "norm" fits `loc` and `scale` (closed form); with `loc` given, `loc` is fixed and only `scale` is fitted.
  - The others fix `loc` (0 unless given) as `fit(x, floc=loc)`: lognorm and expon in closed form,
    gamma by solving log a − ψ(a) = log mean − mean log (scipy's brentq), Weibull by solving its
    shape's score equation. scipy fits Weibull with `floc` by a general optimizer, so its answer is
    near the root, not on it: the engine's log-likelihood is never lower than scipy's.
- `KS.1SAMP(data, dist, [params])`: the one-sample two-sided Kolmogorov-Smirnov test, as
  `scipy.stats.kstest(x, dist.cdf, args=params)` with `method="auto"` (always the exact
  distribution, `kstwo.sf`): spills `statistic` and `pvalue`. `params` are scipy's tuple in its order,
  loc included; left out they are DIST.FIT's (loc 0 for the positive families). A p value against
  fitted parameters is too high (the Lilliefors problem); the description says so.
- `KS.TEST(range, "dist", [params])`: a text second argument makes KS.TEST the one-sample test and it
  answers the p value; two ranges stay the two-sample test. Today `KS.TEST(range, "norm")` is `#DIV/0!`.

## Rules (pure, in their own files)

- `distribution-fit-math.ts`: each family's fit, log-density and CDF; the table rows.
- `ks-one-sample-math.ts`: the statistic and `kstwo.sf`, ported from scipy's `_ksstats.py`
  (Ruben-Gambino ends, Simard-L'Ecuyer's choice of Durbin matrix, Pomeranz, Pelz-Good and Smirnov's
  series), with the Smirnov one-sided distribution as scipy's `smirnov`.

## Edge cases

- Fewer than 2 numbers: `#DIV/0!`. A fitted scale or shape that is 0 or not finite (all values equal
  for norm, lognorm, gamma, Weibull): `#NUM!`.
- lognorm, gamma, Weibull with a value at or below `loc`, expon with a value below `loc`: `#NUM!`
  (scipy raises FitDataError).
- An unknown `dist`: `#VALUE!`; `params` of the wrong count, or a non-positive scale or shape: `#NUM!`.
- Text, logicals and blanks in `data` are skipped, as the other tests read ranges.

## Verification

- `tests/tools/generate_dist_fit_reference.py` (uv, scipy 1.18.1, numpy 2.5.2, printed seed): random
  samples of each family and size; scipy's fit, loglik, AIC, kstest statistic and p, and `kstwo.sf`
  over a grid of (n, d) covering each branch. Committed as `tests/engine/fixtures/dist-fit-reference.json`.
- Closed forms compared to a few ulps; gamma to a stated relative tolerance; Weibull to the root of
  its score equation (computed in the script with brentq) and to scipy's own fit loosely, its
  log-likelihood at least scipy's.
- The issue's examples to the digits shown.
- Property tests with a printed seed (`DIST_FIT_SEED`): the fitted log-likelihood is a maximum (moving
  any free parameter lowers it); the p value is in [0, 1] and falls as D grows.
