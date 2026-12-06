# CODE/CHAR: JIS X 0208 codes as ja-JP Excel

Part of #680 (census refresh at 7f85d547, rank 8), #824.

## Problem

CHAR and CODE number characters by Windows-1252. Japanese Excel (Mac and Windows ja-JP) numbers a double-byte character by its JIS X 0208 code: `CODE("あ")` is 9250 and `CHAR(9250)` is `あ`. The engine answers 63 and `#VALUE!`.

The recorded sets also disagree on codes 128–255 (Mac Roman in Mac en-US, the Shift_JIS single bytes in both ja-JP sets) and on the code of an unknown character (95 on Mac, 63 on Windows). The options and their recorded-case scores are on #824.

## Decision

Earlier decisions: Japanese text follows Mac ja-JP, the rest en-US, and the single-byte table is Windows-1252 (#216). Only the part consistent with all three is implemented:

- CODE: a first character in Windows-1252 keeps its code; otherwise one in JIS X 0208 answers its JIS code (row and cell each plus 32, row as the high byte); otherwise 63.
- CHAR: 1–255 by Windows-1252 as before; a JIS X 0208 code answers its character; anything else `#VALUE!`.
- The table is JIS X 0208 alone, as Mac ja-JP uses it: cp932's NEC row 13 and IBM extensions are not codes (`CODE("髙")` stays unknown). It is read from the runtime's EUC-JP decoder, rows 1–8 and 16–84. Where that decoder gives Windows' variant of a character (`～`, `∥`, `－`, `￠`, `￡`, `￢`), CODE accepts both it and the JIS standard character, and CHAR answers the JIS standard one (`〜`, `‖`, `−`, `¢`, `£`, `¬`).
- Half-width katakana stay unknown: their ja-JP codes 161–223 are Windows-1252's `¡`…`ß`.

Left to the user (#824): the single-byte table for 128–255 and the unknown-character code.

## Approach

`jisX0208.ts` (pure, runtime decoder injected as in `scriptOrder.ts`): the JIS code of a character and the character of a code. `text-characters-math.ts` consults it after Windows-1252.

## Verification

- Census old against new over every recorded case: newly matching ja-JP cases listed; the only en-US changes are `CHAR(9250)`/`CHAR(9507)` (en-US `#VALUE!`), a locale variant.
- Old against new over every code point 1–65535 through CODE, and every code 1–65535 through CHAR: every change is a JIS X 0208 character outside Windows-1252, or a JIS code.
- Generated property kept as a test: `CHAR(CODE(c))` is `c` for every JIS X 0208 character, and each JIS code matches Python's `shift_jis` codec through the Shift_JIS→JIS conversion (fixture).
