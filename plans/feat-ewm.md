# EWM: exponentially weighted mean, std and var as pandas' ewm (#1404)

EMA computes only pandas' `ewm(alpha, adjust=False).mean()` over a series without gaps. EWM adds the
rest of what `Series.ewm` offers for a series in order: the four parametrisations, `adjust`,
`min_periods`, and the weighted standard deviation and variance, with blanks taken as pandas' NaN.

`EWM(values, decay, [kind], [function], [adjust], [min_periods])`

- `kind`: `"alpha"` (the default, as EMA reads its decay), `"span"`, `"com"` or `"halflife"`, in any case.
  Each becomes pandas' centre of mass (`get_center_of_mass`), and alpha = 1 / (1 + com), as pandas
  computes it. Out of pandas' domain (alpha outside (0, 1], span below 1, com below 0, halflife not
  above 0) is `#NUM!`; another word `#VALUE!`.
- `function`: `"mean"` (the default), `"std"` or `"var"` (pandas' default `bias=False`).
- `adjust`: TRUE by default, as pandas.
- `min_periods`: as pandas reads it, truncated to a whole number and at least 1; a point with fewer
  observations so far is `#N/A`.
- `values`: one row or one column. A blank cell or `#N/A` is a missing point (pandas' NaN, weighted as
  `ignore_na=False` weights it); another error is the answer; text that is not a number, or a logical,
  is `#VALUE!`. pandas' NaN in the answer is `#N/A`; a value past the largest number `#NUM!`.

Files:
- `src/engine/functions/ewm-math.ts` (pure): the centre of mass, and the mean and variance recursions
  of pandas' `ewma` and `ewmcov` (window/aggregations.pyx), step by step, including the update pandas
  makes to the new weight when `adjust=False` and com is 1.
- `src/engine/functions/ewm.ts`: the handler and registration.

Tests: `tests/engine/test_ewmReference.ts` against `tests/engine/fixtures/ewm-reference.json`, written by
`tests/tools/generate_ewm_reference.py` (pandas `Series.ewm(...).mean()/std()/var()`, run with `uv run`)
over generated series with blanks, every kind, adjust both ways and several min_periods.
`tests/engine/test_ewm.ts`: the issue's examples; argument and cell errors; pandas' own answers where its
code departs from its documented weights (the adjust=False mean at alpha 0.5, which the variance does not
share) and at a halflife so large that its decay rounds away; generated properties with a printed seed
(EWM with adjust FALSE equals EMA over a series without gaps, std is the square root of var, the mean stays
within the points seen, a constant series has that mean and no variance, a point depends only on the points
up to it).
