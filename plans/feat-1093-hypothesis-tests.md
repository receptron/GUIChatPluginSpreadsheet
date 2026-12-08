# More hypothesis tests (#1093)

Six functions Excel and Google Sheets do not have, each as scipy.stats answers it by default.

## Functions

- `KRUSKAL.TEST(range1, range2, …)`: scipy's `kruskal`, H with the tie correction against
  chi-square with k − 1 degrees of freedom (ranks from `midRanks` in hypothesis-tests-math.ts).
- `LEVENE.TEST(range1, range2, …, [center])`: scipy's `levene`; `"median"` (default), `"mean"` or
  `"trimmed"` (the mean with 5% cut from each end of the group, as scipy's trim_mean).
  The statistic is the one-way ANOVA F of the distances from the centre, so ANOVA.TEST's rule is
  reused. A last argument past the second that is a single value giving text (not a reference or an
  array) names the centre; anything else there is a group, read as every group is.
- `BARTLETT.TEST(range1, range2, …)`: scipy's `bartlett`.
- `FISHER.TEST(table_2x2, [alternative])`: scipy's `fisher_exact`, `"two-sided"` (default),
  `"less"` or `"greater"`; the two-sided p sums every table no more likely than the observed one,
  with scipy's relative tie of 1e-14. Hypergeometric terms from `hypergeometricPmf`.
- `TTEST.1SAMP(range, mu, [tails])`: scipy's `ttest_1samp`; tails 1 or 2 as T.TEST reads them.
- `TUKEY.HSD(range1, range2, …)`: a spilled table laid out as statsmodels' `pairwise_tukeyhsd`
  summary (group1, group2, meandiff = group2 − group1, p-adj, lower, upper, reject at 0.05), the p
  values and the 95% interval from the studentized range distribution as scipy's `tukey_hsd`.
  The engine has no studentized range distribution: it is added (studentized-range-math.ts) as a
  double integral with adaptive Gauss-Kronrod quadrature (quadrature.ts; a piece stops halving
  once its two rules differ by rounding alone, as QUADPACK's, or after a capped number of halvings,
  which bounds the recursion), its quantile by the
  Illinois method on the log tail. Each pair costs a double integral, so the number of groups is
  capped (`MAX_TUKEY_GROUPS` in group-tests.ts).

## Errors

Read as ANOVA.TEST reads its ranges: blanks and text skipped, the first error cell the answer.
What scipy answers NaN for is `#DIV/0!` (an empty group, every value equal, no spread within the
groups; a group of fewer than two values for BARTLETT.TEST and TUKEY.HSD, as scipy requires).
Where scipy's statistic is infinite — LEVENE.TEST's distances, or BARTLETT.TEST's values, not
varying within some group while the groups differ — the answer is 0, as scipy's. BARTLETT.TEST takes
each group's log variance with the group brought near 1 on its own, so groups of very different
sizes keep their digits.
TTEST.1SAMP with fewer than two values or no spread is `#DIV/0!` as T.TEST (scipy answers 0 or
NaN). FISHER.TEST: another shape `#N/A`, a cell that is not a number `#VALUE!`, a count below 0
or not whole `#NUM!`, a total at or past the count HYPGEOM.DIST refuses `#NUM!`, a row or column
of zeros 1 (scipy). An unknown word is `#VALUE!`.

## Verification

- `tests/tools/generate_group_tests_reference.py` (scipy 1.18.1, statsmodels 0.15.0) writes
  `tests/engine/fixtures/group-tests-reference.json`: generated samples with ties, unequal sizes,
  constant groups, tiny samples; the command is in its docstring.
- `tests/engine/test_groupTests.ts`: the fixture, the issue's examples, argument rules both ways,
  and generated inputs (printed seed) against independent references written in the test (the
  statistics from their textbook formulas, Fisher's p by enumerating every table).
- The studentized range tail is checked against an mpmath evaluation of the same double integral.
- Docs: README Statistical list and paragraph, SYSTEM_PROMPT significance functions, and the guard
  in tests/engine/test_documentedFunctions.ts.
