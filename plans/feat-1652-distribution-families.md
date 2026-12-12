# feat: distribution families beyond Excel's (#1652)

Part of #1675.

## Goal

Density, CDF, quantile and survival function for scipy.stats' families, and DIST.FIT for them, matching
scipy 1.18.1. The issue is large, so it lands in two PRs by family group:

1. **Location–scale families without a shape** (this plan's first PR): `cauchy`, `laplace`, `logistic`,
   `uniform`, `gumbel_r`, `gumbel_l`, `rayleigh`; and the new `DIST` function, which also covers DIST.FIT's
   existing five families (`norm`, `lognorm`, `expon`, `gamma`, `weibull_min`).
2. **Families with shapes** (second PR): `t` (df with loc and scale), `triang`, `pareto`, `genpareto`,
   `genextreme`, `truncnorm`.

## Functions

- `DIST(dist, x, [params], [kind])` — scipy's `<dist>.pdf/cdf/sf/ppf(x, *params)`. kind is `"pdf"` (the
  default), `"cdf"`, `"sf"` or `"ppf"`. params are scipy's tuple in its order (shapes, then loc, then scale);
  loc and scale may be left off (0 and 1), as scipy's positional call allows. params may also be DIST.FIT's
  spill, whose name column picks the tuple, so `=DIST("gumbel_r", 0.99, DIST.FIT(B2:B80, "gumbel_r"), "ppf")`
  works. x is read cell by cell: a range or array of x answers each in its shape.
- `DIST.FIT(data, dist, [loc])` and `KS.1SAMP` / `KS.TEST` take the new families.

## Reuse

- `distribution-fit-families.ts` already holds each family's log-density and CDF of the standardised
  variable for DIST.FIT and KS.1SAMP; it gains the survival function and quantile, and the new families.
- Normal, gamma and Student quantiles and tails come from `distribution-math.ts`,
  `distribution-families-math.ts` and `special-functions.ts`.
- Fits share `logLikelihood` (numpy's pairwise sum), `fitRows`, AIC, and `rootOfIncreasing`.
- DIST reads x cell by cell with `numberCellsArg`, kind with `wordArg`, as INTERP2 and SPLINE do.

## Fits

- `laplace` (median, mean absolute deviation) and `uniform` (min, range) in closed form, as scipy's overrides.
- `gumbel_r` and `gumbel_l`: scipy's scale equation solved to adjacent doubles, then loc from scale.
- `logistic`: the two score equations; scipy solves them with `optimize.root` to its default tolerance.
- `cauchy`: scipy has no override and stops its Nelder–Mead near the maximum; DIST.FIT maximises the
  likelihood (the EM iteration for the Cauchy, then Newton), so its loglik is never below scipy's.
- `rayleigh`: a positive family, so loc is held at 0 (or the loc given), as DIST.FIT holds it for gamma and
  Weibull; scale is then closed form, scipy's `fit(data, floc=loc)`.
- The other location families fit loc and scale unless loc is given (`floc`).

## Decisions

- Parameters outside the support (scale ≤ 0) are `#NUM!`; x outside the support gives density 0 and CDF
  0 or 1, as scipy. A quantile outside [0, 1], or one that is infinite (ppf(0) of a family unbounded
  below), is `#NUM!`.
- Tests: closed forms at 1e-12 of scipy's value; closed-form and root-solved fits likewise; the logistic
  and Cauchy fits pinned on loglik (ours at least scipy's, within a tolerance), parameters to a stated
  tolerance, as round 7 pinned fits.

## Second PR: the families with shapes

- A family takes any number of shapes (`StandardFamily.shapes`, checked by `validShapes`); DIST and the
  spill read them positionally and by name.
- t, triang, pareto, genpareto and genextreme are written as scipy's `_logpdf`/`_cdf`/`_sf`/`_ppf`
  (genpareto through scipy.special's Box-Cox helpers, `box-cox-math.ts`). genextreme keeps scipy's
  sign, c = −ξ, and the README says so.
- truncnorm works in logs as scipy does (`log_ndtr`, `ndtri_exp` in `log-normal-tail-math.ts`). Its
  quantile inverts from whichever end the answer lies nearer, not on a's sign as scipy does: scipy's split
  loses digits for q near 1 when a < 0 < b. Its cdf, sf and ppf are pinned against mpmath's exact values.
- Fits: pareto with loc held is scipy's closed form. The others have no closed form; scipy runs its
  generic simplex from one start and often stops short of the highest peak. DIST.FIT runs MINIMIZE's
  restarted simplex from several starts and keeps the highest converged peak, so it is pinned on a
  loglik never below scipy's, and on scipy's parameters where both reach the same peak.
- truncnorm's a and b sit at the sample's ends (that maximises the likelihood for any loc and scale);
  triang is searched with its ends as squared gaps beyond the sample, so an end can reach a value.
- No maximum, #NUM!: genpareto c < −1 or genextreme c > 1 (the density at one value is unbounded), and a
  climb that never converges (truncnorm whose likelihood keeps rising toward the exponential limit).
