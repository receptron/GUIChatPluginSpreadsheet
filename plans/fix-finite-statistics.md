# Statistics near the largest number answer their finite value (#410, first part)

## Problem

A mean, median, deviation or shape statistic of values near the largest number overflowed in its own arithmetic. The answer then became `#NUM!` (since #411), though the statistic itself is a finite number: `=AVERAGE(1E308,1E308)` is 1E308, and `=STDEV(1E308,-1E308)` is about 1.41E308. SKEW and KURT gave a wrong finite value instead: an overflowed standard deviation made every z-score 0.

## Approach

- `src/engine/functions/overflowSafe.ts`: a pure wrapper. When a statistic's answer is Infinity or NaN, it recalculates over the values divided by their largest magnitude, then multiplies back by the statistic's degree: 1 for a mean or a deviation, 2 for a variance, 0 for skewness and kurtosis. Every finite answer is returned exactly as before. An answer too large for a number stays non-finite and becomes `#NUM!`.
- Wrapped where each statistic is defined:
  - AVERAGE, AVERAGEA, AVERAGEIF, AVERAGEIFS and MEDIAN;
  - the STDEV and VAR families, including the A forms;
  - AVEDEV, DEVSQ, SKEW, SKEW.P and KURT;
  - the shared `mean`, which TRIMMEAN and TREND use.
- SKEW and KURT: an overflowed standard deviation now makes the sum NaN, so the wrapper recalculates.
- The normal and t distributions' tails are a separate PR.

## Verification

- **Old against new, ordinary values:** generated calls of these functions and their neighbours answer exactly as on main.
- **Old against new, near the largest number:** every changed answer is `#NUM!` (or SKEW/KURT's wrong value) becoming the finite statistic.
- `tests/engine/test_overflowSafe.ts`:
  - the wrapper in both directions;
  - the reported formulas;
  - a generated check that each statistic of values scaled near the largest number equals the statistic of the small values, scaled back by its degree.
