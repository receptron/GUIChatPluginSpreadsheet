# feat: test statistics and one-sided alternatives (#1481)

Part of #1480.

## Problem

T.TEST, TTEST.1SAMP, MANNWHITNEY.TEST, WILCOXON.TEST, KS.TEST (two samples), KRUSKAL.TEST,
FRIEDMAN.TEST, SHAPIRO.TEST, LEVENE.TEST, BARTLETT.TEST, ANOVA.TEST and FISHER.TEST answer only a p
value. The rank tests and KS.TEST have no one-sided alternative (`"less"` answers `#ERROR!` or
`#VALUE!`), so a result cannot be reported as "U = 26.5, p = .30".

## Design

- A last `detail` flag. When TRUE the test spills its scipy result object as label / value rows:
  `statistic`, `pvalue`, and `df` for the t-tests (scipy's `TtestResult.df`). FALSE or left out keeps
  the single p value, so every existing formula answers as before.
- Fixed-arity tests take the flag at a fixed position:
  `MANNWHITNEY.TEST(x, y, [alternative], [detail])`, `WILCOXON.TEST(x, [y], [alternative], [detail])`,
  `KS.TEST(x, y, [alternative], [detail])` (two samples; the one-sample form is unchanged),
  `SHAPIRO.TEST(x, [detail])`, `FISHER.TEST(table, [alternative], [detail])`,
  `TTEST.1SAMP(x, mu, [tails], [detail])`, `T.TEST(x, y, tails, type, [detail])`.
- Tests over any number of groups (KRUSKAL, LEVENE, BARTLETT, ANOVA.TEST, FRIEDMAN) take the flag as
  their last argument when it is a single value (not a reference, not an array) that is TRUE or
  FALSE. Such an argument read as a group is empty and answered `#DIV/0!` before, so no answer that
  was a number changes. A reference stays a group, as it was.
- `alternative` is scipy's word: "two-sided" (default), "less" or "greater". WILCOXON.TEST's second
  argument is the alternative when it is a single value giving text or a logical.
- The t-tests' `tails` also takes the three words, directional as scipy's `alternative`; 1 and 2 keep
  Excel's meaning (the tail beyond |t|, both tails).
- An infinite statistic (Levene or Bartlett with a group that never varies, Fisher's odds ratio with a
  zero off the diagonal) spills `#NUM!`; scipy's NaN odds ratio (a row or column of zeros) `#DIV/0!`.

## Rules (pure functions)

- `testResult.ts`: the result type, the label / value rows, and the answer chosen by the flag.
- Each math file returns `{ statistic, pvalue, df? }` and its p value is computed exactly as before for
  the two-sided case. One-sided p: Mann-Whitney P(U ≥ U₁) / P(U ≤ U₁) exact or normal with continuity;
  Wilcoxon P(W ≥ r₊) / P(W ≤ r₊); KS P(D⁺ ≥ d) by counting lattice paths outside one diagonal, Hodges'
  approximation past the exact limit, as scipy's ks_2samp.

## Verification

- A fixture from scipy 1.18.1 (`tests/tools/generate_test_statistics_reference.py`).
- Old-vs-new differential: the same generated formulas in the existing call shapes evaluated by
  origin/main's engine and by this branch's, every answer compared.
- Property tests with a printed seed: the detail row's p equals the plain p, and the two-sided p is
  twice the smaller one-sided p wherever the test is symmetric.
