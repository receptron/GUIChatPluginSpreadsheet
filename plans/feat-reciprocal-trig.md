# feat: COT, CSC, SEC, COTH, CSCH, SECH, ACOT, ACOTH; trigonometry element by element (#334)

`trigonometry-math.ts`: `reciprocalOf` (#NUM! from 2^27 in absolute value or for an overflow,
#DIV/0! where the function is 0) gives the six reciprocals; ACOT is π/2 − atan; ACOTH is #NUM! within 1.
`more-mathematical.ts` registers them with the existing `fixed` helper.

The trigonometric and hyperbolic functions, old and new, join the element-by-element list in
registry.ts, so `=SIN(A1:A9)` spills as in Excel 365.

Verification: Microsoft's examples; a differential of the existing functions on single values
against main (identical); `tests/engine/test_reciprocalTrig.ts` with generated identities.
