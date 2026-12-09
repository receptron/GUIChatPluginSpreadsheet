# Tests on counts (#1227)

Four functions Excel and Google Sheets do not have (checked against both official lists), each
answering as its scipy or statsmodels reference does by default.

## Functions

- `CHISQ.CONTINGENCY(observed, [correction])`: scipy's `chi2_contingency`. Spills scipy's four
  results as label and value rows — `statistic`, `pvalue`, `dof`, then `expected_freq` over the
  expected table (each row total times each column total over the grand total), padded with blanks
  to the table's width. `correction` (default TRUE, as scipy) applies Yates' continuity correction
  only where there is one degree of freedom, moving each observed count towards its expectation by
  half or by the whole gap when that is smaller, as scipy does. No degrees of freedom (a single row
  or column) is a statistic of 0 and a p of 1, as scipy.
- `CRAMERS.V(observed, [correction])`: `scipy.stats.contingency.association(method="cramer")`,
  sqrt(chi² / (n · min(r − 1, c − 1))); `correction` defaults to FALSE, as scipy's.
- `PROPORTIONS.ZTEST(successes, trials, [alternative])`: statsmodels' `proportions_ztest` over two
  samples (each argument two numbers) with the pooled proportion, answering the p value as Z.TEST
  and the other `.TEST` functions answer theirs. The alternative is `"two-sided"` (default),
  `"less"` or `"greater"`, FISHER.TEST's words, with statsmodels' `"smaller"` and `"larger"` read
  as the same.
- `MCNEMAR.TEST(table_2x2, [exact], [correction])`: statsmodels' `mcnemar`, both flags TRUE by
  default as there: exact is twice the binomial lower tail of the smaller off-diagonal count at
  one half (at most 1); otherwise chi-square with one degree of freedom of
  (|b − c| − 1)² / (b + c), the 1 dropped when `correction` is FALSE.

## Errors

The table is read as FISHER.TEST reads its table: an error cell is the answer, a cell that is not
a number `#VALUE!`, a count below 0 `#NUM!`. FISHER.TEST's 2×2 reader is shared by MCNEMAR.TEST
(another shape `#N/A`, a count not whole `#NUM!`). CHISQ.CONTINGENCY accepts counts that are not
whole, as scipy does; CRAMERS.V refuses them with `#NUM!`, as scipy refuses a non-integer table.
Where scipy raises for a zero expected count (a row or column of zeros) the answer is `#DIV/0!`,
as CHISQ.TEST answers an expected 0; where scipy answers NaN (CRAMERS.V with a single row or
column) it is `#DIV/0!` too. A total past the largest number is `#NUM!`.

PROPORTIONS.ZTEST: another number of values `#N/A`, a count below 0 or above its trials, or trials
below 0, `#NUM!`; no trials, or a pooled proportion of 0 or 1 (statsmodels' NaN), `#DIV/0!`.
MCNEMAR.TEST without the exact test and with no discordant pairs (b + c = 0) is `#DIV/0!`:
statsmodels answers NaN uncorrected and an infinite statistic (p 0) corrected, neither meaningful.
An unknown alternative is `#VALUE!`.

## Verification

- `tests/tools/generate_count_tests_reference.py` (scipy and statsmodels pinned in its header)
  writes `tests/engine/fixtures/count-tests-reference.json`: the issue's examples, the Yates
  default and its absence, exact and asymptotic McNemar, zero cells, degenerate tables, and
  generated tables of several shapes.
- `tests/engine/test_countTests.ts`: the fixture, argument rules both ways, and generated tables
  (printed seed) against independent references written in the test (Pearson's statistic from
  its definition, CHISQ.TEST over the expected table, BINOM.DIST for the exact McNemar, NORM.S.DIST
  for the z test).
- Docs: README Statistical list and paragraph, SYSTEM_PROMPT significance functions, and the guard
  in tests/engine/test_documentedFunctions.ts.
