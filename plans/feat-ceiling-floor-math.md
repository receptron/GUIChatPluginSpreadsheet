# feat: CEILING.MATH, FLOOR.MATH, CEILING.PRECISE, FLOOR.PRECISE, ISO.CEILING (#325)

`src/engine/functions/rounding-math.ts` (pure): the significance's sign ignored and 0 giving 0; the
.PRECISE forms always up (toward +∞) or down; the .MATH forms the same, except that a mode other than
0 rounds a negative number away from zero (CEILING.MATH) or toward zero (FLOOR.MATH). Built on
`toMultiple` from math-ops.ts (now exported), which rounds at Excel's 15 significant digits.

`functions/rounding.ts` registers them; they join the element-by-element list in registry.ts
(every argument is one value).

Tests: `tests/engine/test_ceilingFloorMath.ts`, Microsoft's examples and generated properties.
