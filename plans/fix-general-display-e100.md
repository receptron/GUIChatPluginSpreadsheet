# fix: General display keeps one digit fewer past E±99

Issue #739 (part of #680, left over from row 14).

## Problem

Excel's General display (what `TEXT(x,"General")` answers and what a standard-width cell shows)
writes `1.23456789012345E+99` as `1.2346E+99`; the engine writes `1.23457E+99`. Same for E-99.
E+98 keeps six digits in both.

## Rule

General shows a number in an 11-character budget. Scientific form `d.ddddddE+dd` fills it with six
significant digits. Once the decimal exponent reaches 99 in size, Excel budgets for a three-digit
exponent and keeps five digits — at E-99 too, although that exponent is written with two digits.
This is the same threshold at which the coercion (`generalNumberText`) keeps 14 digits instead of 15.

Which exponent decides (before or after rounding) does not change the text: rounding across the
threshold lands on a power of ten, written `1E+99` either way.

## Change

- `src/engine/generalDisplayText.ts`: the scientific form keeps one digit fewer when the exponent
  reaches 99 in size. Decimal form never fits at those exponents, so nothing else moves.
- Tests: recorded cases, and a generated-input property for the digit count by exponent.

## Verification

- Census old against new over the goldens holding TEXT or General (en-US, ja-JP Mac and Windows,
  IronCalc): the E±99 cases and `TEXT(VALUE("1.23456789e-100"),"@")` newly match, none lost.
- Old against new over generated doubles across the whole range: every changed answer has an
  exponent at least 99 in size, and the new text is the old one rounded to five digits.
- Browser check of the demo with huge and tiny numbers before and after.

## Not in scope

ja-JP rejecting the English `General` word, `[DBNum]G/標準`, `TEXT(-subnormal,"G/標準")` as `-0`,
and the 16th-digit tie (it does not reach a function that writes at most ten digits).

Also left: when decimal and scientific form are equally near, Excel writes scientific form for
`9.999999E-05` (`1E-04`) and `1.0000001E-05` (`1E-05`) but decimal for `0.00010000001`. Two rules
fit those records (decimal only when it shows as many digits as the value holds, or scientific when
rounding reaches the next power of ten); they part on unrecorded values such as `1.23450001E-05`.
