# ja-JP collation: long-vowel and iteration marks, script order, kanji order

Part of #680 (row 3), #779.

## Problem

Excel (Mac 365 ja-JP) compares text with ICU's Japanese tailoring. The engine compares with an English order, so:

- `"かー"="かあ"` is FALSE: a long-vowel mark after a kana should weigh as that kana's vowel.
- `"かゝ"="かか"` is FALSE: an iteration mark should repeat the kana before it (`ゞ` voiced).
- `"亜"<"一"` and `"あ"<"α"` are FALSE: kanji should sort in JIS X 0208 order, and kana and kanji before other scripts (Greek, Cyrillic, Hangul, …).

The same equalities decide UNIQUE, GROUPBY, the lookups, COUNTIF/SUMIF, SWITCH, FILTER and D-function criteria.

## Approach

- `kanaMarks.ts` (pure): replaces each `ー` after a kana with that kana's vowel and each iteration mark after a kana of its script with the kana it repeats, one character for one. The half-width `ｰ`, and `ー` after `ン`, a half-width voiced mark or anything else, are left as they are, as ICU's Japanese tailoring leaves them. `textCollation.ts` and `textFold.ts`'s `characterFold` read text through it.
- `scriptOrder.ts` (pure): the weight of a character outside the ASCII table. Characters of Latin, kana and the common scripts keep their code point order; unified ideographs follow, JIS X 0208 kanji first in JIS order (from the runtime's EUC-JP decoder, as `byteText.ts` reads Shift_JIS), then the rest by code point; every other script follows those.
- Mac ja-JP is the target. Where Mac en-US or Win ja-JP record otherwise, that is a locale variant, as in #690.

## Verification

- The recorded Mac ja-JP collation cases that now match, kept as a fixture.
- Census old against new over every recorded case; en-US and Win changes listed as locale variants.
- Old against new over generated text mixing ASCII, kana, kanji, width forms and symbols, through `=`, `<`, SORT, MATCH (0, 1, -1) and COUNTIF; every changed answer explained by one of the rules.
- Generated check against this runtime's `Intl.Collator("ja")` for the kana marks and kanji order.
- SORT in the demo browser.
