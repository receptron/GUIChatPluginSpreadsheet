# feat: text sections in the cell display, and the sign of a negative that rounds to zero (#1542)

Part of #1522.

## Problem

- A text cell formatted `@" x"` shows `abc`, while `TEXT(A1, "@"" x""")` gives `abc x`. The cell display skips text.
- `-0.4` formatted `0` shows `0`. Excel shows `-0`.

## Ground truth

- Microsoft, "Review guidelines for customizing a number format": a text section is always the last section, and the
  `@` in it stands for the text typed. Without a text section, text is not affected by the format.
  https://support.microsoft.com/en-us/office/review-guidelines-for-customizing-a-number-format-c0a1d1fa-d3f4-4018-96b7-9c9354dd99f5
- That page does not cover the sign. Excel Tips, "Getting Rid of Negative Zero Amounts", documents it: a value like
  -0.000001325 shown with two decimals "would show ... as -0.00", because the value Excel keeps is below zero.
  https://excelribbon.tips.net/T009901_Getting_Rid_of_Negative_Zero_Amounts.html
- The recorded subnormal cases (`subnormal-text-excel.json`) stay as they are. A negative subnormal has no digits
  to write and shows `0.000` without a sign.

## Design

- `textSectionDisplay.ts` is pure. It holds `textThroughFormat`, moved out of TEXT, and `shownText`, which the cell
  display uses. A text cell with an explicit format shows through the format's text section, exactly as TEXT writes
  it. Fills are dropped, and a code TEXT refuses leaves the text unchanged. Empty text stays blank.
- `textFormat.numberSign` makes the sign follow the value, not the rounded digits. Subnormals keep the recorded
  exception. TEXT and the cell display share this code path, so they agree.

## Verification

- Unit tests both ways, a property that the display and TEXT agree over generated text and codes, and the recorded
  Excel fixtures unchanged.
