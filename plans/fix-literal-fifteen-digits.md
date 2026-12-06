# fix: number literals past 15 significant digits (#822, part of #680)

## Rule (from recordings)

Excel reads a number written in a formula as it reads number text: the first 15 significant digits
kept, the rest dropped (truncated, not rounded). Evidence: `VALUETOTEXT(1234567890123456)` is
`1234567890123450`, `VALUETOTEXT(99999999999999990000)` is `99999999999999900000`,
`VALUETOTEXT(1.23456789012345678)` is `1.23456789012345`, `TEXT(1.000000000000015,…)` keeps `…01`.
The text parser already does this (`decimalTextValue`: `VALUE("9999999999999999")`,
`"1234567890123456789e289"+0` match). A number already held by a cell (from a file) is not re-read.

## Change

- New pure module `src/engine/literalDigits.ts`: a formula's tokens with each number token of more
  than 15 significant digits replaced by the value `decimalTextValue` reads from it; a token it
  cannot read (exponent out of range) is left as written. Tokens of 15 digits or fewer are untouched.
- Applied once, in `readAsExcel` (calculator.ts), where a cell formula is first read, so values the
  engine writes back into formula text while evaluating are never re-read.
- A number typed into a cell through the editor (`parseNonStringInput`) is read the same way
  (`typedNumberValue`); number text in a cell already goes through `decimalTextValue`.
- Tests that wrote full doubles into formulas as literals hold them in cells instead; the BETA.INV
  references near p = 1 are recomputed for the 15-digit literal.

## Verification

- Old vs new differential over generated formulas: literals of 1–20 significant digits, every
  exponent, both signs, in arithmetic, comparisons, functions and array constants; every changed
  answer explained; ≤15-digit literals byte-identical.
- Full engine suite, test:fixtures, census over all goldens old vs new.
- Demo: a 16-digit number typed into a cell and into a formula.
