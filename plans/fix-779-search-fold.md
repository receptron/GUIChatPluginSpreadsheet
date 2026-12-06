# SEARCH folds width and kana as the lookups do

Part of #680 (row 3), #779.

## Problem

Mac Excel 365 (ja-JP and en-US) finds text in SEARCH and SEARCHB with the same character fold its lookups use, but the engine folds only case:

- `SEARCH("ア","あいう")` and `SEARCH("ア","ｱｲｳ")` are 1; the engine answers #VALUE!.
- `SEARCH("ａ","ABC")` is 1 and `SEARCH(" ","a　b")` is 2.
- `SEARCH("c","ＡＢＣ")` is 3: the answer is the position in the text as written.
- `SEARCHB("ア","xあいう")` is 2.

The fold stays one character for one: `SEARCH("ガ","ｶﾞ")`, `SEARCH("ss","ß")` and `SEARCH("ﾞ","゛")` miss.

## Approach

- `searchFold.ts` (pure): folds a text character by character with `characterFold`, keeping a character the fold drops (a control) so no position is lost, and records for each folded unit where it starts in the written text.
- `wildcardIndex` in `functions/text.ts` matches the pattern over the folded `within_text` and maps the match back. Only the pattern's literal runs are folded (`patternSource`, as the criteria matcher does), so a full-width `？`, `＊` or `～` stays a literal character. SEARCHB reaches the same code through `locateSubstring`.
- Win ja-JP records no fold (#VALUE! for each case above, and `"あ"="ア"` FALSE): a locale variant, as in #690 and #779.

## Verification

- The recorded Mac ja-JP search_fold cases as a test, with the generated property: with no wildcard, SEARCH answers the first position from which the folded `within_text` starts with the folded `find_text`.
- Census old against new over every recorded case.
- Old against new over generated text mixing ASCII, kana, width forms, case-special letters and wildcards through SEARCH (with and without start) and SEARCHB; every changed answer explained by the property.
