# feat: SUMX2MY2, SUMX2PY2 and SUMXMY2 (#344)

`functions/pair-sums-math.ts` (pure): the three sums over `NumericPairs`.

`functions/more-mathematical.ts` reads each array argument as a grid (a range's cells, a table, an
expression's array, or one value), answers the first error in either, and pairs them with
`numericPairs`, the rule CORREL uses: a pair with text, a logical or a blank on either side is
skipped, and arrays of different sizes are #N/A. An answer past the largest double is #NUM!.
Tests: `tests/engine/test_pairSums.ts`.
