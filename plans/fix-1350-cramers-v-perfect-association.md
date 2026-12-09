# CRAMERS.V of a perfectly associated table is exactly 1 (#1350)

`=CRAMERS.V({1,0,0,0;0,3,8,8})` answers just below 1. #1337 clamped the answer at 1 from above; the
rounded expected counts can also leave it below. Seed `UNIT_INTERVAL_SEED=54417` of
`tests/engine/test_unitInterval.ts` draws that table.

## The true value

φ² = χ²/n = Σ O²/(R·C) − 1. Since O/C ≤ 1, Σ O²/(R·C) ≤ Σ O/R = r, so φ² ≤ r − 1, with equality exactly
when every column holds a single nonzero count; the same with rows and columns swapped. So when every
line across the longer side has one nonzero count (and no line is empty), V = 1 exactly; computed with
rationals the failing table gives χ² = 20 = n. scipy's `association(method="cramer")` rounds such tables to
either side of 1. Excel has no CRAMERS.V.

## Change

- `src/engine/functions/contingency-math.ts`: a pure `isPerfectAssociation(observed)`; `cramersV` answers
  1 for such a table when Yates' correction does not apply (it lowers the statistic, so a corrected 2×2
  stays below 1). The clamp stays for tables near perfect.
- Yates' condition (`correction` and one degree of freedom) read through one helper by both functions.

## Tests

- Unit cases for `isPerfectAssociation`: wide, tall and square perfect tables; one stray count; an empty
  line; a single nonzero line.
- `test_unitInterval.ts`: the generated perfect tables, and their transposes, answer exactly 1.
- Seed sweep before and after over seeds 1–3000 plus the reported seed.
