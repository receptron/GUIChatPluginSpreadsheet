# fix: TEXT of a subnormal number (#802)

Part of #680 (census refresh row 6).

## Goal

TEXT, and the cell display that reads a code the same way, write a subnormal number (below the smallest normal double, 2^-1022) as Excel does in formulon's `subnormal_text_render` recordings (Mac en-US, Mac ja-JP and Windows ja-JP agree).

## Rule, read from the recordings

- A positive number below 2^-1026 is 0 to TEXT: it takes the zero section and the zero condition, and exponent form writes it as 0 does (`0.00E+00`). 2^-1026 itself is not 0. A negative subnormal is never 0 (`(0)` from the negative section).
- A subnormal TEXT does not read as 0 has no digits:
  - exponent form writes every integer placeholder as 0, `#` included, and the exponent is minus their count (`0.00E-01`, `000.00E-03`, `0,000.00E-04`). With no digit to place, the engineering-form question that makes the code reader decline `000.0E+00` does not arise, so such a code is written too. The minus sign stays.
  - a fraction keeps the minus sign (`-0    `).
  - plain codes and General write 0 without a sign (`0.000`, `0`).
- Under conditions, a negative number whose section is literal text only writes that text (`[<0]"n";…` gives `n`). A section that writes a number for a negative under conditions still declines: Microsoft does not document its sign.
- The General display (`generalDisplayText.ts`, the grid's General and `TEXT(x,"General")`) writes a subnormal as `0`, either sign, as ja-JP's `G/標準` recordings do.

## Where

- `src/engine/subnormalText.ts` (new, pure): the 2^-1026 reading and the "no digits" test.
- `textFormat.ts`: read the value first; the sign rule for digitless exponent and fraction forms; General of a subnormal.
- `numberLayout.ts`: the digitless exponent form; the reader accepts any mantissa for it.
- `formatSections.ts`: a negative under conditions takes a literal-only section.
- `generalDisplayText.ts`: a subnormal is `0`.

Left out: ja-JP `G/標準` read as General without `[DBNum]`, DOLLAR's ja-JP yen form, arithmetic flushing (other rows).

## Verification

- Census old vs new over the touched goldens: the recorded cases newly matching, none lost.
- Old-vs-new differential over generated doubles across the subnormal range, the boundary at 2^-1022 and at 2^-1026, both signs, through TEXT with many codes, FIXED, `&` and VALUETOTEXT; every changed answer explained by the rule. The generator and the property become a permanent test.
- A cell in the demo browser.
