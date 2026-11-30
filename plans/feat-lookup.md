# feat: LOOKUP (#305)

`src/engine/functions/lookup-vector-math.ts` (pure): `vectorCells`, `arrayFormVectors` (wide table:
first row and last row; otherwise first column and last column), `lookupAnswer` over the shared
approximate match from #295, which passes over errors and other kinds, so the
`LOOKUP(2,1/(condition),results)` idiom finds the last match. `functions/lookup.ts` registers LOOKUP
(2 or 3 arguments).

Tests: `tests/engine/test_lookupFunction.ts`, including a generated sorted-column check.
