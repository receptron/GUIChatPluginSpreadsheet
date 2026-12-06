# Number to text: Excel's coercion form (#713, part of #680 row 14)

## Rule

`generalNumberText` writes a number the way Excel coerces it to text (`&`, VALUETOTEXT, ARRAYTOTEXT,
text functions):

1. 15 significant digits; when the 15-digit form's decimal exponent is 99 or more in size, those
   15 digits rounded half up to 14 (Excel rounds its own digits, not the binary value).
2. Decimal form while its text, the sign not counted, has at most 20 characters; scientific form
   (`1E+20`, `1.23456789012E-09`, exponent at least two digits) past that.
3. Zero, values below the smallest normal number (row 9) and non-finite values: unchanged.

## Evidence

Recorded Mac Excel cases in `valuetotext_general_threshold_probes*`, `number_text_digits` and the
IronCalc VALUETOTEXT sheet. No recorded `&` case lies between 1E+15 and 1E+20 or between 1E-19 and
1E-06; `&` follows VALUETOTEXT there because both are one coercion (formulon, calibrated on Mac
Excel, also uses one routine). Flagged for review.

## Not changed

- Complex-number text and the data-profile note: they keep the compact form (`compactNumberText`,
  proved equal to the previous rule by a differential). Excel's complex text keeps 15 digits at
  E+307 (recorded IMEXP), so the coercion rule does not apply to it.

- Cell General display / `TEXT(x,"General")` (`generalDisplayText`): width-limited, a separate rule.
- Literal truncation to 15 digits on formula entry, and ties at the 16th digit: separate rules.

## Verification

- Census old vs new over every golden: cases newly matching, none newly failing.
- Differential old vs new over generated doubles across the whole range; every changed answer is
  explained by rule 1 or 2. Generator and property kept in `tests/engine/test_generalNumberText.ts`.
