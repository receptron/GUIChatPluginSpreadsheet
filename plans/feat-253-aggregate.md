# feat: AGGREGATE (#253)

AGGREGATE was #NAME?. Summing or averaging a column past its errors (`#N/A` from lookups) is its
usual use.

- `aggregateOptions.ts` (pure): the function function_num names (1–19), whether it takes an array
  and k (14–19), what the options leave out (0–3 nested SUBTOTAL / AGGREGATE cells; 2, 3, 6, 7
  errors; the odd ones would also leave hidden rows out, and none is hidden here; another number is
  #VALUE!), and whether a formula is a nested total.
- `functions/aggregate.ts`: functions 1–13 are handed the references cut around the cells left
  out (`rangesWithout` from SUBTOTAL); 14–19 get the numbers left as an array constant, with k. The
  registered function does the work in both. The cell being calculated is never left out, so a
  reference to itself is still circular.
- `subtotalRanges.ts`: what MEDIAN, MODE.SNGL and the .S / .P variance functions answer when
  nothing is left.

Verification: `tests/engine/test_aggregate.ts`.
