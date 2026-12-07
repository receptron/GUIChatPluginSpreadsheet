# DEC2BIN / DEC2OCT / DEC2HEX of empty text (#1024)

Part of #680, row 22 of the census ranking.

## Problem

`=DEC2BIN("")` answers `"0"`. Excel answers `#VALUE!` (golden `radix_b_18_dec2bin`, recorded on Mac en-US, Mac ja-JP and Win ja-JP).

## Rule (from the goldens)

- DEC2X reads its number as a number, so empty text is `#VALUE!`.
- A blank cell is 0 (`dec2bin_arg1_blank_cell`).
- The digit functions (X2DEC, X2Y) read empty text as 0 (`radix_bin2dec`, `radix_b_16_hex2bin`).

## Change

- New pure function `engineeringNumber(value, emptyText, dayFirst)` in `src/engine/functions/engineeringNumber.ts`. `emptyText` says whether empty text is 0 or `#VALUE!`.
- `strictNumber` keeps empty text as 0.
- New reader `decimalNumber` refuses it. A blank cell still evaluates to 0.
- DEC2X's number argument uses `decimalNumber`.
- No golden records `""` for the other users of `strictNumber` (places, DELTA, GESTEP, Bessel, CONVERT, COMPLEX), so they are unchanged and pinned by a test.

## Verification

- Census, old vs new, over every golden using these functions.
- Generated differential, old vs new engine.
- Permanent generated test with `DECIMAL_EMPTY_TEXT_SEED`.
- Mutation checks.
