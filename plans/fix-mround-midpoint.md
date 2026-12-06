# fix: MROUND rounds a quotient just below a half as Excel does (#705, part of #680 row 16)

## Problem

`MROUND` rounds `|number| / |multiple|` with `Math.round`, so a quotient that binary arithmetic leaves a
hair below a half (`0.145 / 0.01`) rounds down. Excel's recorded answers round it up, while still rounding
down quotients a little further below the half (`6.05 / 0.1`, `1.005 / 0.01`).

## Rule

The whole number of steps is the floor of the quotient, plus one when the quotient's fraction is at least a
half less a small tolerance. The recorded cases bracket the tolerance tightly; the constant sits inside that
bracket. ROUND's rule (15 significant digits of the scaled value) does not fit: it would round
`MROUND(6.05,0.1)` up, which Excel does not.

Unchanged: matching signs required (`#NUM!` otherwise), a zero number or multiple is 0, an overflowing
quotient is `#NUM!`, the product read at 15 digits.

## Steps

1. Pure helper `nearestWholeStep` beside `roundToMultiple` in `src/engine/functions/integer-math.ts`.
2. Recorded Excel cases into `tests/engine/fixtures/mround-midpoint-excel.json` with a test file.
3. Unit tests in both directions plus a generated-input property test (quotients around a half, both
   sides of the tolerance, huge and tiny magnitudes, negative pairs).
4. Census old vs new over every golden that calls MROUND; old-vs-new differential over generated inputs.

## Out of scope

ROUND / CEILING / FLOOR (no failing recorded case). `MROUND(VALUE("6.05"),…)` in comma-decimal locales and
the error order of `MROUND("x",1/0)` belong to other rows.
