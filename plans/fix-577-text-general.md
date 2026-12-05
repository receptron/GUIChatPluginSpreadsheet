# TEXT(x,"General") writes the General display form (#577)

## Problem

The General section of a TEXT format wrote a number as `&` does, with 15 significant digits (#463). Excel writes it through the General display format: `TEXT(1/3,"General")` is `0.333333333`, and `TEXT(123456789012,"General")` is `1.23457E+11`.

## Ground truth

- IronCalc's `xlsx/tests/calc_tests/TEXT/TEXT.xlsx` (saved by Excel), sheet NUMBERS, column H: every recorded General row.
- SheetJS's format library test list (`ssf`, `test/general.json`) for wider coverage. It agrees with the recorded rows.

## Rule

- `src/engine/generalDisplayText.ts`, pure: decimal form rounded to 11 characters (the sign not counted) when it is at least as near the number as 6-digit scientific form and is not 0; otherwise scientific form with up to 6 significant digits and a two-digit exponent.
- `src/engine/textFormat.ts`: a General section writes through it. `&`, CONCAT and the text functions keep `generalNumberText` (15 digits).

## Verified

Every numeric case in both sources matches. The generated-number test checks:
- decimal form fits the width;
- scientific form keeps at most 6 digits;
- the text reads back to 6 significant digits;
- the sign mirrors.

## Left alone

- A number whose rounding crosses a boundary (`9999999999.9`, `99999999999.9`, `9.99999E-10`) takes the nearer form after rounding. Neither source records such a number. SheetJS's code answers some of them differently (it truncates at the 1E+10 boundary), but that is its implementation, not a recorded Excel answer.
- A three-digit exponent (`9.51778E+268`) keeps 6 mantissa digits. Neither source records one, so whether Excel narrows the mantissa there is unverified.
- A cell displayed with a code holding General plus sections, colours or literals (`[Red]General`) reads through the same section code, so it now shows the display form too, as an Excel cell does.
- `mm###` (date codes mixed with digit placeholders) is `#VALUE!` in Excel and text here; noted in #577, not fixed here.
