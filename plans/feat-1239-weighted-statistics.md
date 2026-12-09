# Weighted statistics (#1239)

Only AVERAGE.WEIGHTED exists. Three partners for survey weights and pre-aggregated counts, none of
them an Excel or Google Sheets name (checked against both official lists):

- `MEDIAN.WEIGHTED(values, weights)`
- `PERCENTILE.WEIGHTED(values, weights, k)`, k from 0 to 1 as PERCENTILE.INC takes it
- `STDEV.WEIGHTED(values, weights, [ddof])`

## Which weighted percentile

statsmodels' `DescrStatsW.quantile`, the SAS weighted definition (PCTLDEF=5 with weights): with the
distinct values y₁ < y₂ < … carrying their summed weights, s_j the sum of the first j and W the
total, pW strictly between s_j and s_{j+1} answers y_{j+1}, and pW equal to s_j answers the average
of y_j and y_{j+1}.

Chosen over numpy's `quantile(weights=…, method="inverted_cdf")` because it reduces to MEDIAN: with
equal weights, or whole-number weights read as counts, MEDIAN.WEIGHTED is MEDIAN of the values
repeated by their counts, and the median of an even number of values is the average of the middle
two. numpy's inverted CDF answers the lower of the two, so MEDIAN.WEIGHTED(x, 1s) would differ from
MEDIAN(x).

Two places where statsmodels' code departs from its own definition, and the engine follows the
definition:

- A value of weight 0 is left out. statsmodels keeps it in its tie table, so `[1, 2, 3]` weighted
  `[1, 0, 1]` has median 1.5 there, as if the 2 sat on the boundary.
- "pW equals s_j" is decided relative to W: within 1e-10 of W. statsmodels compares with an
  absolute 1e-10, so weights of order 1e-12 make every point a hit; the answer would change with
  the unit of the weights. The tolerance stays that wide so that a k typed to 15 digits (Excel's
  precision, e.g. 0.333333333333333 for a third) still lands; a running weight within that share of
  pW counts as equal. k = 0 and k = 1 answer the first and last values outright, as the definition does; a weight
  below 1e-10 of the total can otherwise sit within the tolerance of its neighbour's running weight
  (or vanish from W in rounding), so only the ends are decided apart from it.

The reference generator removes weight-0 pairs before calling statsmodels and draws weights where
its tolerance and the relative one agree, so the fixture is the definition.

MEDIAN.WEIGHTED is PERCENTILE.WEIGHTED at 0.5.

## Standard deviation

`DescrStatsW(values, weights, ddof).std`: the square root of Σw(x − x̄_w)² / (Σw − ddof), x̄_w the
weighted mean, a value of weight 0 left out (so a huge one cannot turn the sum into NaN). ddof is 0 when left out (statsmodels' default, the weights as shares); ddof 1 is
STDEV.S over the values repeated by whole-number counts.

## Arguments and errors

Values and weights are read as AVERAGE.WEIGHTED reads one pair (its `pairsAt`): the same shape or
`#VALUE!`, a pair with a cell that is not a number left out, the first error cell the answer, a value
written directly read as a number. Then, as AVERAGE.WEIGHTED: a negative weight `#NUM!`; weights
adding to 0 (or no pairs) `#DIV/0!`. k outside 0..1 is `#NUM!` (PERCENTILE.INC). ddof below 0 is
`#NUM!`; Σw − ddof at or below 0 is `#DIV/0!` (as STDEV.S of one value).

## Files

- `src/engine/functions/weighted-statistics-math.ts`: the pure rules.
- `src/engine/functions/weighted-statistics.ts`: handlers and registration; `pairsAt` exported from
  sheets-statistics.ts.
- `tests/tools/generate_weighted_statistics_reference.py` (numpy, statsmodels pinned) writes
  `tests/engine/fixtures/weighted-statistics-reference.json`.
- `tests/engine/test_weightedStatistics.ts`: the fixture, the rules both ways, and generated inputs
  (printed seed) against properties that hold without the reference: equal weights give MEDIAN and
  STDEV.P, whole-number counts give MEDIAN / STDEV.S of the repeated values, scaling the weights
  changes nothing, and the percentile is monotone in k.
- Docs: README Statistical list and a paragraph, SYSTEM_PROMPT, the documented-functions guard.
