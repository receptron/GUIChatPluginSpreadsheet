# feat: FIXED, DOLLAR and NUMBERVALUE, and VALUE reading a time (#271)

FIXED, DOLLAR and NUMBERVALUE were #NAME?, and `=VALUE("16:48:00")` was #VALUE!.

- `numberText.ts` (pure), as Microsoft's pages define each: FIXED rounds half away from zero to
  `decimals` (negative rounds left of the point; above 127 is #VALUE!) with thousands commas unless
  no_commas; DOLLAR adds a dollar sign and puts a negative amount in parentheses; NUMBERVALUE drops
  spaces and group separators, reads the decimal separator, divides by 100 per trailing %, and is
  #VALUE! for one separator used as both, two decimal separators or a group one after the decimal.
- `functions/number-text.ts`: the handlers (decimals default to 2).
- VALUE (text.ts): text that is no number is read as a time, perhaps after a date, by the rules
  DATEVALUE and TIMEVALUE use (timeText.ts).

Verification: `tests/engine/test_numberText.ts`, with Microsoft's examples and a generated check
that NUMBERVALUE reads back the rounded number FIXED writes.
