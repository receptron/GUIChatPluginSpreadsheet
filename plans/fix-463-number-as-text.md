# Fix #463: a number becomes text as Excel's General writes it

## Problem

Wherever a calculated number becomes text, the engine writes JavaScript's `String(number)`:
`=0.1+0.2&""` is `0.30000000000000004`, `=1E21&""` is `1e+21`, `=LEN(1/3)` is 18. Excel writes
the number as General does: at most 15 significant digits, and `1E+21` / `1E-07` in scientific form.

## The rule, in one place

`src/engine/generalNumberText.ts` (new, pure): `generalNumberText(number)`.

- The number rounded to 15 significant digits (Excel's precision).
- Decimal form while the rounded number's decimal exponent is from -6 up to 14; scientific form
  outside that, written as Excel writes it: the mantissa without trailing zeros, `E`, a sign and at
  least two exponent digits (`1E+21`, `1E-07`, `1.15292150460685E+18`).
- 0 and -0 are `0`.

The switch points are the uncertain part: from 1E+15 up a number has more digits than Excel holds,
and below 1E-06 matches General's display of `1E-07`. They are named constants, and the PR says they
are not checked in real Excel.

## Where it is used (every number-to-text conversion that yields a value)

- `&`: each operand of the join is passed through a `__text` call (as `^` is through `__pow`), so a
  number operand is written by the rule.
- `toString` in `registry.ts`: every text function that reads a number as text (LEN, LEFT, MID,
  FIND, SUBSTITUTE, EXACT, CONCAT, CONCATENATE, TEXTJOIN, REPT, ...).
- `TEXT(x,"General")`: the General section.

## Left as is (stated in the PR)

- Formula text the engine writes a number back into (`renderOperand`): it must keep every digit.
- Comparisons and sorting (`compareCellValues`, QUERY, criteria): they compare numbers as numbers.
- Cell display of a number without a format, which is the UI's reading, not a formula's text.

## Tests

- `tests/engine/test_generalNumberText.ts`: the rule's cases, and a generated property: the text read
  back as a number equals the number rounded to 15 significant digits, and never has more than 15
  significant digits.
- Engine cases for `&`, LEN, TEXTJOIN, TEXT General, FIND, EXACT.
- A generated differential against main: every difference is a number written by the rule.
