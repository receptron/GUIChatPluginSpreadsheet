# ANOVA.RM and MANOVA (#1599)

Part of #1583. Ground truth: statsmodels 0.15.0, `AnovaRM` (balanced designs) and `MANOVA.mv_test`.

## Functions

- `ANOVA.RM(values, subjects, within1, [within2], [has_header])`: the repeated-measures (within-subject) analysis of variance in long format, one row per observation.
  - Output: a header row, then a row per effect in statsmodels' order (`within1`, `within2`, `within1:within2`) with F Value, Num DF, Den DF and Pr > F.
  - Each effect is tested against its interaction with the subject, as AnovaRM does; the highest within interaction against the residual, which is the same term.
  - Effect names are the headers of the within columns with `has_header`, else `within1` and `within2`.
- `MANOVA(responses, groups, [has_header])`: the one-way multivariate analysis of variance of the response columns across the groups, as `MANOVA.from_formula("y1 + … ~ C(g)").mv_test()` answers its group term.
  - Output: a header row, then Wilks' lambda, Pillai's trace, Hotelling-Lawley trace and Roy's greatest root with Value, Num DF, Den DF, F Value and Pr > F, by statsmodels' `multivariate_stats` approximations.

## Rules

- **Reading** (pure, own file): each argument is one column or one row; the values flatten in order. Lengths that differ are #N/A. A row with a blank in any argument is left out. The first error cell is the answer. Values or responses that are text or a logical are #VALUE!. Labels (subjects, levels, groups) are numbers or text, matched as SORT matches them; TRUE and FALSE as 1 and 0.
- **ANOVA.RM**:
  - Every subject must have exactly one observation in every cell of the within levels; anything else is #N/A (AnovaRM refuses it; the engine has no aggregate_func).
  - Sums of squares by the balanced-design decomposition: each term's effect at an observation is the inclusion-exclusion over its factors' marginal means, and its sum of squares the sum of the squared effects over all observations. Degrees of freedom are the products of (levels − 1).
  - A single subject, or a factor with a single level, leaves no degrees of freedom: #DIV/0!. An error mean square of 0 is #DIV/0!, as ANOVA.TABLE answers it.
- **MANOVA**:
  - Fewer than two groups: #DIV/0!.
  - The error SSCP E (within groups) and the hypothesis SSCP H (between groups). E singular (its smallest eigenvalue, at unit diagonal, below a relative tolerance), including fewer error degrees of freedom than responses: #NUM!.
  - The eigenvalues λ of E⁻¹H from the symmetric E^-1/2 H E^-1/2; θ = λ / (1 + λ) are statsmodels' eigenvalues of (E + H)⁻¹H, those at or below its tolerance dropped as it drops them.
  - With p responses, q = groups − 1 and v = n − groups, the four statistics and their F approximations follow `multivariate_stats` line for line. A degree of freedom at or below 0, or an F that is not finite, is #NUM! in that row's F and p.

## Ground truth and tests

- `tests/tools/generate_repeated_measures_reference.py` writes `tests/engine/fixtures/repeated-measures-reference.json`: AnovaRM with one and two within factors (numbers and text levels, shuffled rows), MANOVA with two to four responses and two to four groups.
- `tests/engine/test_repeatedMeasures.ts` covers the reference cases, the argument rules both ways (shapes, headers, blanks, errors, unbalanced designs), the pure rules, and generated properties with a printed seed (`REPEATED_MEASURES_SEED`): ANOVA.RM's F does not depend on the row order or on shifting a subject's values, and its one-factor F equals the two-way ANOVA2 without replication; MANOVA with one response equals the one-way ANOVA F for all four statistics.
