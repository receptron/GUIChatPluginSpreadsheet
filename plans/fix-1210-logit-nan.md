# fix: LOGIT generated test reads NaN on separated data (#1210)

Part of #680.

## What fails

`LOGIT_SEED=710792 npx tsx --test tests/engine/test_logit.ts` stops at "case 12 score 0: NaN".
For that case LOGIT answers `#NUM!`, and the multi-x generated test reads the coefficient cells
as numbers, so the score is NaN.

## Engine or test?

The test. The case's outcomes are separated: a linear program over its rows (scipy `linprog`)
finds a direction w ≠ 0 with (2y − 1)·xᵀw ≥ 0 on every row, and statsmodels' `Logit.fit()` warns
of perfect separation and does not converge, its log-likelihood running to 0. There is no
maximum-likelihood fit to report; `#NUM!` is LOGIT's documented answer for separated data.

The single-x generated test already asserts "#NUM! exactly when the x separates the outcomes".
The two-or-three-x test assumed many rows never separate, which is false with a few columns
on a coarse grid.

## Fix

- A pure, exact separation check for the generated data
  (`tests/engine/logitSeparation.ts`): the outcomes are separated (completely or quasi) when
  some w has (2y − 1)·xᵀw ≥ 0 on every row and > 0 on one. Xw depends only on the column
  space, so the check first keeps a basis of the columns (exact integer elimination); over a
  basis that set of w is a pointed cone, so if it is not {0} it has an extreme ray, fixed by p − 1 independent rows on
  which it is 0. The check enumerates those row subsets, takes each one's null direction by
  cofactors, and tests both signs. The generated x lie on a quarter grid, so working in
  quarters keeps every product an exact integer.
- The two-or-three-x test asserts `#NUM!` only when the data are separated or the x are
  dependent (no unique fit either way), and checks the score, errors and LOGIT.PREDICT on the
  fitted cases as before; a vanishing score at a finite fit is itself proof the data are not
  separated.
- The determinant helpers move into that file, shared with the fit checks.
- A pure-rule test pins the check on hand-built cases both ways, and against the one-x rule
  on generated one-x data whose x varies (the one-x rule counts an x that never varies as
  separated, a tie; the general check does not, since no row is strictly on one side).
- Widening found a second flake in the same file: the single-x test requires both kinds
  (separated and fitted) among its cases, and a seed's cases can all be fitted. It now checks
  its cases, then more until both kinds have appeared, up to a cap; the first cases are the same
  as before, so every seed that passed still checks what it checked.

No engine change.

## Verification

- Sweep the generator over thousands of seeds: every engine `#NUM!` case is separated by
  scipy's LP and non-convergent in statsmodels; list the seeds the old test fails on and run
  the new test on each of them.
- The new check agrees with scipy's LP on the swept cases.
