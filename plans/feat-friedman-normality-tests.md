# Friedman, Jarque-Bera and Anderson-Darling tests (#1241)

Three tests Excel and Google Sheets do not have (checked against both official lists), each
returning the p value scipy.stats answers.

## Functions

- `FRIEDMAN.TEST(range1, range2, range3, …)`: scipy `friedmanchisquare`. One range per treatment,
  paired by position as WILCOXON.TEST pairs two; a position where any range lacks a number is left
  out; ranges of different sizes are #N/A. Ranks within each position (`midRanks`), Friedman's
  chi-square with the tie correction, upper tail on k − 1 degrees of freedom. At least three
  ranges (minArgs), as scipy requires.
- `JARQUEBERA.TEST(range)`: scipy `jarque_bera`: n/6·(S² + K²/4) from the biased skewness and
  excess kurtosis, chi-square tail on 2 degrees of freedom.
- `ANDERSON.TEST(range, [dist])`: scipy `anderson(x, dist, method="interpolate")`, the explicit
  choice scipy 1.17+ asks for (calling without `method` is deprecated). `"norm"` (default) and
  `"expon"`; the p value is np.interp of A² over Stephens' critical values (rounded to three
  decimals as scipy rounds them) and their levels, so it lies in [0.01, 0.15]. scipy's other
  distributions (logistic, gumbel, weibull_min) need iterative fits and are left out (#VALUE!).

## Errors

Read as ANOVA.TEST reads its ranges (blanks and text skipped, the first error cell the answer).
Where scipy answers NaN: #DIV/0! (no values, values that never vary, a normal fit with fewer than
two values, every Friedman block tied throughout). A value below 0 with `"expon"`: #NUM! (it cannot
come from an exponential distribution; scipy would compute a statistic of infinity and answer
0.01). Another distribution word: #VALUE!.

Skewness, kurtosis and A² do not change when the data is multiplied by a constant, so data far from
1 is first scaled by a power of two (pairScale.ts), which is exact.

## Verification

- `tests/tools/generate_normality_tests_reference.py` (scipy 1.18.1) writes
  `tests/engine/fixtures/normality-tests-reference.json`: Friedman samples with and without ties,
  Jarque-Bera over several shapes and sizes, Anderson-Darling for both distributions with the
  statistic recorded too, including samples drawn until a dozen land inside the interpolated range.
- `tests/engine/test_normalityTests.ts`: the fixture, argument rules both ways, and generated
  samples (printed seed) against references written in the test: Friedman's textbook statistic
  with ranks counted by comparison, Jarque-Bera from its moments, and ANDERSON.TEST's p staying in
  [0.01, 0.15] and never rising as the statistic rises.
- Docs: README Statistical list and paragraph.
