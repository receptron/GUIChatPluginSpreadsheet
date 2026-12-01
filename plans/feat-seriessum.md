# feat: SERIESSUM (#351)

`functions/series-sum-math.ts` (pure): `seriesSum`, Σ aᵢ·x^(n+i·m), each power by `power` (POWER's
rules: 0 to a negative power #DIV/0!, 0^0 #NUM!, a negative base to a fractional power #NUM!); the
first error answers, and a sum past the largest double is #NUM!.

`functions/series-sum.ts` reads x, n and m as numbers and the coefficients as a grid (a range, a
table, an expression's array or one value): a blank cell of a range is 0 ("" written elsewhere, or a formula's "", is text), an error is the answer, anything else
that is not a number is #VALUE!. `registry.ts`: SERIESSUM is partly element by element over x, n and
m, as LOOKUP is over its first argument. Tests: `tests/engine/test_seriesSum.ts`.
