# ANOVA tables as the Analysis ToolPak (#1447)

The three ToolPak ANOVA tools as spilled formulas, and Welch's one-way test.

- `src/engine/functions/anova-math.ts` (pure):
  - `oneWaySums` — the between and within sums of squares, the arithmetic ANOVA.TEST has always
    used, now shared (ANOVA.TEST answers the same, proved old against new over generated groups);
  - `oneWayTable` — Source of Variation / SS / df / MS / F / P-value / F crit / eta squared, rows
    Between Groups, Within Groups, Total, as statsmodels `anova_lm(ols("y ~ C(g)"), typ=1)`;
  - `welchAnova` / `welchTable` — scipy `f_oneway(..., equal_var=False)`: F, its degrees of freedom
    (the denominator's not whole), p and F crit;
  - `twoFactorTable` — rows Sample / Columns / Interaction / Within / Total with replication and
    Rows / Columns / Error / Total without, the ToolPak's labels, as statsmodels
    `anova_lm(ols("y ~ C(A)*C(B)"), typ=1)` (and `C(A)+C(B)`).
- `src/engine/functions/anova.ts`: ANOVA.TABLE(range1, range2, …, [method]) and
  ANOVA2(table, [rows_per_sample]).
- ANOVA.TEST takes the same last `"classic"` / `"welch"` word, read as LEVENE.TEST reads its
  centre (that rule moves to its own file, shared).
- Errors: groups read as ANOVA.TEST reads them; ANOVA2's cells must all be numbers (`#VALUE!`),
  rows a whole multiple of rows_per_sample (`#N/A`: the ToolPak refuses unbalanced data), at least
  two levels of each factor (`#DIV/0!`, no degrees of freedom); an F with no error variance is
  `#DIV/0!` in its cell.

Tests: `tests/engine/test_anovaTables.ts` against `tests/engine/fixtures/anova-reference.json`,
written by `tests/tools/generate_anova_reference.py` (statsmodels 0.15.0, scipy 1.18.1, pandas
3.0.5) over the issue's examples and generated balanced designs; properties over seeded groups
(SS adds up, F crit is F.INV.RT, the two-group Welch p is T.TEST type 3).
