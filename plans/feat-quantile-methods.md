# QUANTILE with numpy's methods, and RANKS as a fraction (#1408)

Excel has PERCENTILE.INC (numpy's "linear") and PERCENTILE.EXC (numpy's "weibull" within its range)
only. numpy and pandas take a method; pandas' rank takes pct.

## QUANTILE(data, q, [method])

- data is read as PERCENTILE reads it: the numbers of a range or array, text, logicals and blanks in
  a range left out, an error the answer. pandas' Series.quantile likewise skips NaN.
- q is a number from 0 to 1 (`#NUM!` outside, as numpy refuses it); an array of q answers each, laid out
  as the q are, as PERCENTILE.INC does (QUANTILE joins the k-th-of-a-list functions in registry.ts).
- method is one of numpy's thirteen, in any case: "linear" (the default), "lower", "higher",
  "midpoint", "nearest", "inverted_cdf", "averaged_inverted_cdf", "closest_observation",
  "interpolated_inverted_cdf", "hazen", "weibull", "median_unbiased", "normal_unbiased"; another word
  is `#VALUE!`.
- The rule is numpy's `_quantile`: a virtual index per method, clipped to the sorted values' ends,
  numpy's round half to even for "nearest", the discrete methods' boundary rules, and numpy's `_lerp`
  (from the upper value when the weight is at least one half). No data is `#NUM!`, as PERCENTILE.

## RANKS(values, [method], [ascending], [by], [pct])

- pct TRUE divides each rank by the number of ranked points (within its group when by is given), and
  for "dense" by the number of distinct values, as pandas' `rank(pct=True)`. FALSE by default.

Files:
- `src/engine/functions/quantile-math.ts` (pure): the method table, the virtual index and the
  interpolation.
- `src/engine/functions/quantile.ts`: QUANTILE's handler and registration.
- `src/engine/functions/series-order-math.ts`: `ranked` takes pct; `series-order.ts` reads it.

Tests: `tests/engine/test_quantile.ts` and `tests/engine/test_quantileReference.ts` against
`tests/engine/fixtures/quantile-reference.json`, written by `tests/tools/generate_quantile_reference.py`
(numpy `quantile(x, q, method=m)`, pandas `Series.rank(method, ascending, pct=True)` and its groupby,
run with `uv run`) over generated data, every method, q at 0, 1 and between, ties and missing points;
the issue's examples; the cross-checks against PERCENTILE.INC and PERCENTILE.EXC; argument errors;
generated properties with a printed seed.
