# feat: CUMMAX, CUMMIN, EXPANDING and ROLLING2 (#1096)

CUMSUM, CUMPROD and ROLLING exist; a running maximum or minimum, an expanding window and a rolling statistic of two series do not. Four functions, none in Excel's or Google Sheets' catalog, in the existing time-series style (a series is one row or one column of numbers; text that is a number counts, a blank or other text is `#VALUE!`, an error cell is the answer; the answer spills along the series):

- `CUMMAX(values)`, `CUMMIN(values)`: pandas `cummax()`, `cummin()`.
- `EXPANDING(values, function, [min_periods])`: pandas `expanding(min_periods).agg(function)`. For each point, the function over every point up to it, given as a column, as ROLLING gives its window. The function is a name (`AVERAGE`, `MAX`, `STDEV`, …) or a LAMBDA of one parameter, as for ROLLING. min_periods is 1 when left out (pandas' default); a point with fewer points is `#N/A`. min_periods is a whole number from 0 (`#NUM!` otherwise); one past the length leaves every point `#N/A`, as pandas.
- `ROLLING2(values1, values2, window, function, [min_periods])`: a function of two series over each point's window, as pandas `rolling(window, min_periods).corr(other)` / `.cov(other)`. The function is a name of a two-argument function (`CORREL`, `COVARIANCE.S`, `SLOPE`, `RSQ`, …) or a LAMBDA of two parameters, given the two windows as columns. The series must be the same length (`#N/A` otherwise, as Excel's paired functions). window and min_periods as ROLLING's. A separate name keeps every existing ROLLING call unchanged.

## Shape

- `cumulativeMax` / `cumulativeMin` beside `cumulativeSum` in `series-fill-math.ts`, registered with the same handler.
- `expandingWindows(count, minPeriods)` beside `rollingWindows` in `series-transforms-math.ts`; ROLLING and EXPANDING share one "aggregate over windows" step in `series-transforms.ts`.
- ROLLING2 in its own file (`series-pairs.ts`), with a two-parameter aggregator built on `tableCallee` (`let-lambda.ts`). EXPANDING and ROLLING2 join ROLLING in `functionValues.ts`, so a function name given to them is kept as a function.

## Verification

- `tests/tools/generate_expanding_reference.py` (seeded, pandas pinned) writes `tests/engine/fixtures/expanding-reference.json`; `tests/engine/test_expandingReference.ts` compares at a relative error of 1e-9: CUMMAX, CUMMIN, EXPANDING with mean, sum, max, min, median, std and var at generated min_periods, and ROLLING2 with CORREL and COVARIANCE.S at generated windows (longer than the series too) and min_periods. `#N/A` exactly where the window has fewer than min_periods points; where pandas answers NaN for nothing to divide by (std of one point, correlation of a constant window), any error.
- Unit tests both directions: the issue's pandas examples, blanks and text, error cells, mismatched lengths, a bad min_periods, a LAMBDA, a function of the wrong arity.
- Property tests over generated series (printed seed): EXPANDING equals ROLLING with the window the series' length at the same min_periods; CUMMAX equals EXPANDING with MAX; ROLLING2 with CORREL is symmetric in its series.
- Mutation check of each rule against the tests.
- ROLLING's handler now goes through the shared window step: its answers before and after are compared over generated calls (series with blanks, text, errors and overflowing values; rows and columns; windows and min_periods in and out of range; names, LAMBDAs and non-functions), every answer the same.
- README. The SYSTEM_PROMPT sentence and its guard-list entries go to #1274, which adds them with the others in one batch.
