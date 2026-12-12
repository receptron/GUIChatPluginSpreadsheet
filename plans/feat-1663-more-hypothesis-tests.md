# feat: more hypothesis tests (#1663)

Ground truth: scipy 1.18.1 and statsmodels 0.15.0 (numpy 2.5.2), statistics and p values to 1e-12.

## Functions

Sample tests follow their siblings (LEVENE.TEST, MANNWHITNEY.TEST): the p value, or with a last TRUE
the statistic and the p value (and df where the test has one) as label / value rows.

- `NORMAL.TEST(range, [detail])` — `scipy.stats.normaltest` (K², χ²(2)). Fewer than 8 values `#N/A`.
- `SKEW.TEST(range, [alternative], [detail])` — `skewtest`; fewer than 8 values `#N/A`.
- `KURT.TEST(range, [alternative], [detail])` — `kurtosistest`; fewer than 5 values `#N/A`.
- `FLIGNER.TEST(range1, range2, …, [center], [detail])` — `fligner`, centre "median" (default), "mean" or "trimmed" (0.05), as LEVENE.TEST reads it.
- `MOOD.TEST(x, y, [alternative], [detail])` — `mood`, with Mielke's tie formula.
- `ANSARI.TEST(x, y, [alternative], [detail])` — `ansari`, method "auto": the exact null distribution when both samples have fewer than 55 values and nothing ties, the normal one (with the tie variance) otherwise.
- `BRUNNERMUNZEL.TEST(x, y, [alternative], [detail])` — `brunnermunzel`, t distribution.
- `COCHRANQ.TEST(table, [detail])` — statsmodels `cochrans_q`: rows are subjects, columns treatments, a success is the table's largest value; statistic, p, df.
- `TREND.TEST(table, [scores], [detail])` — statsmodels `Table(table).test_ordinal_association(col_scores=scores)`: the linear-by-linear association test, the Cochran-Armitage trend test for a 2×k table; statistic is the z score; row scores 0, 1, …; column scores 0, 1, … unless given.

Regression and stratified tests always spill labelled rows, as BREUSCHPAGAN.TEST does:

- `MANTELHAENSZEL.TEST(tables, [correction])` — each row of `tables` one stratum's 2×2 table as four counts a, b, c, d (row by row); statsmodels `StratifiedTable`: the pooled odds ratio, `test_null_odds(correction)` statistic and p, `test_equal_odds()` (Breslow-Day) statistic and p.
- `WHITE.TEST(known_y, [known_x])` — `het_white(resid, add_constant(x))`: LM, its p, F, its p.
- `RESET.TEST(known_y, [known_x], [power], [use_f])` — `linear_reset(OLS(y, add_constant(x)).fit(), power, "fitted", use_f)`: statistic, p, df (and the denominator df with use_f).
- `GOLDFELDQUANDT.TEST(known_y, [known_x], [sort_column], [split], [drop], [alternative])` — `het_goldfeldquandt(y, add_constant(x), idx, split, drop, alternative)`: F and its p. sort_column counts known_x's columns from 1; split and drop as statsmodels reads them (a fraction below 1 of n, else a count).

## Errors

Error cells and error arguments pass through; a word outside the list `#VALUE!`; too few values `#N/A`
(normaltest, skewtest, kurtosistest) or `#DIV/0!` where scipy answers NaN (an empty sample, no spread);
a table of another shape `#N/A`; a regression it cannot fit `#NUM!`.

## Files

Pure rules in `*-math.ts` files beside the existing families (normality, scale and rank, contingency,
regression diagnostics); handlers registered with the existing families. Fixture from
`tests/tools/generate_more_tests_reference.py`, tests in `tests/engine/test_moreTests.ts`.
