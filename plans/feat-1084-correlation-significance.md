# Correlation significance: CORREL.TEST and Kendall in CORRMATRIX (#1084)

## Change

- `CORREL.TEST(array1, array2, [method])`, not an Excel or Sheets name: the two-sided p value of the
  correlation under no association, `"pearson"` (default), `"spearman"` or `"kendall"`, as
  scipy.stats' `pearsonr`, `spearmanr` and `kendalltau` answer it by default.
  - Pairs read as CORREL reads them (`pairsFrom`): the first error in either range is the answer,
    a pair with a blank or text on either side is skipped, ranges of different sizes as CORREL.
  - Pearson and Spearman: I_{1−r²}((n−2)/2, ½), the t tail with n − 2 degrees of freedom, through
    the engine's incomplete beta (`regularizedBetaFromLogs`) with logs so 1 − r² keeps its digits.
  - Kendall: exact for untied samples up to scipy's size (or with at most one pair out of order),
    by counting orderings by their discordant pairs; otherwise the normal approximation of S with
    the tie-corrected variance, through `normalUpperTail`.
  - A side that never varies, or fewer than two pairs: `#DIV/0!` as the coefficient. Two pairs:
    1 for Pearson and Kendall, `#DIV/0!` for Spearman, as scipy (NaN). Another method `#VALUE!`.
- `CORRMATRIX(range, "kendall")`: Kendall's tau-b, as pandas' `corr(method="kendall")`. The method
  reader is shared with CORREL.TEST. On the diagonal of a column with fewer than two distinct
  numbers pandas' Kendall writes 1 (it skips i == j) where its Pearson and Spearman write NaN; the
  engine keeps `#DIV/0!` for every method, as its README already states for a constant column.
- `kendall` in descriptive-math.ts is split into `kendallTotals` (the pair counts) and the ratio,
  so the p value reuses the counts; behaviour proved unchanged by an old-vs-new run.

## Not changed

- A confidence interval for r (Fisher z) is left out; the issue lists it as optional.

## Verification

- `tests/tools/generate_correlation_tests_reference.py` (scipy and pandas, run with the command in
  its docstring) writes the fixtures; each p is computed from exact fractions and checked against
  scipy's default answer.
- `tests/engine/test_correlationTests.ts`: the fixtures, the argument rules both ways, and generated
  samples (printed seed) against the closed-form t tail and Kendall's p by enumerating orderings.
