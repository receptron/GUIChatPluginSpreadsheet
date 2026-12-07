# ASC keeps ヴ and turns ￥ into `\`

Part of #680 (row 11); issue #900.

## Problem

Both ja-JP recordings (formulon `width` goldens) answer `=ASC("ヴ")` with `ヴ` and `=ASC("￥")` with `\`.
The engine answers `ｳﾞ` and `￥`.

## Change

- `src/engine/widthText.ts`, `halfWidth`:
  - a voiced or semi-voiced katakana is split into a half-width base and mark only when its base is in the
    カ–ト or ハ–ホ rows (`ガ` → `ｶﾞ`, `パ` → `ﾊﾟ`, as before). `ヴ`, `ヷ` and `ヺ` stay as they are.
  - `￥` (U+FFE5) becomes `\`. cp932 writes the half-width yen sign as byte 0x5C, and Unicode reads that
    byte as the backslash.
- DBCS and JIS are unchanged. The ja-JP reading of numbers (`halfWidthAscii`) touches only U+FF01–U+FF5E and
  U+3000, so it is unchanged too.
- README: ASC's sentence names the two exceptions.

## Decisions (recorded on #680)

- `ヷ` and `ヺ` follow `ヴ` (no recording): Excel's table halves only the カ–ト and ハ–ホ voiced rows.
- `￣` and the other full-width signs U+FFE0–U+FFE6 other than `￥`, and DBCS of `\`, have no recording and stay
  as they are.

## Tests

- Recorded `width` cases in a fixture (Mac ja-JP).
- Every BMP code point: ASC of it answers what it answered before, except `￥`, `ヴ`, `ヷ` and `ヺ`.

## Verification

- census3 old vs new over the goldens holding ASC, DBCS or JIS.
- Old/new differential of ASC over every BMP code point and over generated katakana texts.
