# Integration and gradient of sampled data: TRAPEZOID and GRADIENT (#1111)

## Change

- `TRAPEZOID(y, [x])`: the area under the samples by the trapezoidal rule, as numpy's `trapezoid`:
  the sum over neighbouring points of (x[i+1] − x[i])·(y[i] + y[i+1])/2. x left out (or written
  empty) is unit spacing. x need not increase: a step backwards counts negatively, as in numpy.
  One point is 0.
- `GRADIENT(y, [x])`: the rate of change at each point, as numpy's `gradient` with the default
  `edge_order=1`: one-sided differences at the two ends, second-order central differences inside
  (the unevenly spaced formula when x is uneven, `(y[i+1] − y[i−1]) / (2h)` when every step is the
  same, which is the branch numpy takes). Spills one value per point along the series.
- Neither name is an Excel or Google Sheets function.

## Argument rules

- y and x are series as the time series functions read them (`seriesArg`): one row or one column
  of numbers, text that is a number counted; a blank or other text is `#VALUE!`, an error cell is
  that error, a table of several rows and columns is `#VALUE!`.
- x of another length than y: `#N/A`, as the paired functions (`SUMXMY2`, `CORREL`) answer it.
- GRADIENT of a single point: `#VALUE!` (numpy raises: at least two points are needed).
- A step of 0 where GRADIENT divides by it: that point is `#DIV/0!` (numpy's inf or nan). Any other
  result past the largest number: `#NUM!` (numpy's inf), per point for GRADIENT, the whole answer
  for TRAPEZOID.

## Verification

- `tests/tools/generate_calculus_reference.py` (numpy, command in its docstring) writes
  `tests/engine/fixtures/calculus-reference.json` over generated series, even and uneven x,
  backwards steps and repeated x; the test compares at a relative error of 1e-12 of the sum of the
  magnitudes of the terms.
- `tests/engine/test_calculus.ts`: the fixture, argument rules both ways, and properties over
  generated series with a printed seed: TRAPEZOID is exact on straight lines, adds over a split
  point, flips sign with x reversed; GRADIENT is exact on straight lines everywhere and on
  parabolas inside; TRAPEZOID of GRADIENT relates to the end values on lines.
