# fix: shares that are provably within [0, 1] stay there (#1335)

## Problem

`=CRAMERS.V({0,2,2;1,0,0})` answers just above 1 for a perfectly associated table, so the
generated test in `tests/engine/test_countTests.ts` fails for `COUNT_TESTS_SEED=859114`.

Root cause: the expected counts (row total × column total / n) are not exact in binary when n is not
a power of two, and each Pearson term (O − E)² / E rounds again. The sum lands an ulp or so above its
exact value n · min(r − 1, c − 1), so the share χ² / (n · min) is above 1 and its root is too.
scipy's `contingency.association(method="cramer")` has the same rounding (it answers above 1 too).

## Wider view

The same rule ("a quantity bounded by an identity, computed by a rounding formula") lives in:

| Function | Bound and why | Overshoots today? |
|---|---|---|
| CRAMERS.V | χ² ≤ n · min(r − 1, c − 1); Yates only shrinks each gap | yes |
| CORREL / PEARSON | Cauchy–Schwarz: \|Sxy\| ≤ √(Sxx · Syy) | yes, for collinear data |
| SPEARMAN, RSQ, GROUPBY/PIVOTBY CORREL | built on CORREL | yes, through CORREL |
| LINEST / OLS r² (ssreg / sstotal) | least squares: ssreg + ssresid = sstotal | yes, for an exact fit |
| KENDALL | integer counts; √ is correctly rounded and monotone | no (proof in PR) |
| SHAPIRO.TEST (1 − W, asin of √W for n = 3) | generated equally spaced data | no |
| PEARSON.TEST tail | already clamps r | — |

References: scipy `pearsonr` clips r to [−1, 1]; statsmodels' r² is 1 − ssr/tss, at most 1;
numpy/pandas did not overshoot on the probed cases. No recorded Excel case has an overshooting
answer (all perfect-correlation goldens are exactly ±1, which the engine already answers).

## Decision: clamp, not a reformulation

Each exact value is provably within the interval (table above), so a clamp only removes rounding
and never hides a real value. The alternatives are worse:
- χ² = n(Σ O²/(R·C) − 1) is exact on this table but not in general, and it cancels catastrophically
  near independence, where CHISQ.CONTINGENCY needs the digits.
- r² = 1 − ssresid/sstotal loses the relative digits of a small r².

## Change

- `src/engine/functions/unitInterval.ts` (pure): `withinUnitInterval` ([0, 1]) and
  `withinSignedUnitInterval` ([−1, 1]); NaN passes through.
- CRAMERS.V takes the root of the clamped share; CORREL clamps r; LINEST's r² is clamped.
  `correlationTail` reuses the shared clamp.

## Tests

- Unit tests of both clamps: inside, at, past each end, ±0, NaN, ±Infinity.
- CRAMERS.V({0,2,2;1,0,0}) is exactly 1.
- Generated collinear data: |CORREL| ≤ 1, RSQ ≤ 1, LINEST r² ≤ 1.
- The count-tests generated test over many seeds.
- Old-vs-new differential over generated inputs: every changed answer is an overshoot moved to the bound.
