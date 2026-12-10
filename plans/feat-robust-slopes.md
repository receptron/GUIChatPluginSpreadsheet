# feat: THEILSLOPES and SIEGELSLOPES, robust trend lines (#1455)

## Goal

SLOPE, LINEST and OLS are least squares, which one bad point drags. Add scipy's two robust lines:

- `THEILSLOPES(known_y, known_x, [alpha])` = `scipy.stats.theilslopes(y, x, alpha)`: spills a header and
  slope, intercept, low_slope, high_slope.
- `SIEGELSLOPES(known_y, known_x, [method])` = `scipy.stats.siegelslopes(y, x, method)`: spills a header
  and slope, intercept; method "hierarchical" (default) or "separate", in any case.

## Rules (scipy 1.18.1, `_robust_slopes` in scipy/stats/_correlation.py)

- Points are paired as SLOPE pairs them (`pairsFrom`): an error in either range answers first, ranges
  of different sizes are `#N/A`, a pair with a blank or text on either side is left out.
- Slopes are `(y_i − y_j)/(x_i − x_j)`; pairs with equal x are left out (scipy sets them NaN and omits
  NaN in its median). Medians are `stats.quantile(…, 0.5)`, method linear: `(1−g)·y[j] + g·y[j+1]`.
- Theil-Sen: the median of the slopes of every pair i < j; the intercept is scipy's default
  `method="separate"`, median(y) − slope·median(x) (scipy's "joint" is not offered: the issue asks for
  scipy's default and names the rule in the description). Confidence limits: alpha above 0.5 is
  taken as 1 − alpha; z = Φ⁻¹(alpha/2); Sen's variance with tie corrections for x and y; the sorted
  slopes at Ru = min(round((N − zσ)/2), N − 1) and Rl = max(round((N + zσ)/2) − 1, 0), numpy's
  half-to-even rounding; a negative variance gives NaN limits, answered `#N/A`.
- Siegel: each point's median slope to every other point with a different x, then the median of
  those; intercept "hierarchical" is median(y − slope·x), "separate" the median over points of each
  point's median of y_i − slope_ij·x_i.
- Refusals: no pair with different x (one point, or every x equal) is `#DIV/0!` (scipy answers NaN);
  alpha not strictly between 0 and 1 is `#NUM!`; an unknown method `#VALUE!`.
- Cost: both take every pair, O(n²) slopes; more than 2000 points is `#NUM!` (stated in the README).

## Files

- `src/engine/functions/robust-slopes-math.ts`: the pure rules.
- `src/engine/functions/robust-slopes.ts`: argument reading and registration (spills).
- `src/engine/functions/index.ts`: import.
- README: a paragraph, and both names in the Statistical list.

## Verification

- `tests/tools/generate_robust_slopes_reference.py` (scipy 1.18.1, `uv run`) writes
  `tests/engine/fixtures/robust-slopes-reference.json`: the issue's example, ties in x, a constant y
  with tied x (NaN limits), lines with noise and outliers, small and large magnitudes, two points,
  every x equal; alphas including 0.05 and random ones. `tests/engine/test_robustSlopesReference.ts`
  requires every number within 1e-12 relative of scipy's and scipy's NaNs as the errors above.
- `tests/engine/test_robustSlopes.ts`: the issue's example, arguments, the rules, and seeded
  properties (`ROBUST_SLOPES_SEED`): an exact line is recovered by both rules, the slope lies within
  its limits and a narrower alpha's limits inside a wider one's.
- SYSTEM_PROMPT is frozen: the sentence goes on #1274.
