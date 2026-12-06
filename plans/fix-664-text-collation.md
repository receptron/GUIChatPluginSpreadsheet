# Fix #664: compare text the way Excel does

## Rules (from the recorded Mac 365 en_US goldens)

Excel compares text by three rules, not one.

1. **Collation**: `=` and `<`, SORT and SORTBY, UNIQUE, GROUPBY and PIVOTBY, SWITCH, FILTER through `=`,
   XLOOKUP and XMATCH exact, and a COUNTIF, SUMIF or D-function criteria without wildcards. Two texts
   are equal when, after these folds, their characters and accents are equal:
   - compatibility decomposition (NFKD): full-width and half-width forms, circled and superscript
     digits, roman numerals, ligatures such as ĳ, the ideographic space, half-width voiced marks
   - case, as before
   - kana: hiragana to katakana, small kana to large
   - ß to ss, ς to σ
   - U+00AD and U+200B ignored, as the C0 controls already are; a run of ignorables at the end still
     counts, as one unit that sorts before every character (`"a"&UNICHAR(1)>"a"`, `<"ab"`)

   Order: ー and ヽ (ゝ ゞ ヾ fold to them) sort after the other symbols and before every kana.
2. **Character by character**: MATCH, VLOOKUP and HLOOKUP exact, and every lookup's wildcard pattern
   (XLOOKUP's too). Each character folds to one: case, width, kana, small kana, one-character
   compatibility forms (①, ², Ⅰ), ς to σ. ß is not ss, ĳ is not ij, ｶﾞ is not ガ.
3. **Criteria wildcards** (COUNTIF `"x*"`, the D-functions' text criteria): rule 2, then composed, so
   ｶﾞ is ガ while ß and ĳ still do not expand.

A numeric criteria (`"2"`) matches text as written, case aside: it skips `²` though `"2"="²"`.

## Where

- `textFold.ts`: kana fold, the character-by-character fold, the composed fold, wildcard patterns.
- `textCollation.ts`: the collation key (rule 1).
- `lookupTextKey.ts`: the text rule an exact lookup uses; `exactMatchIndex.ts` keys texts per rule.
- `registry.ts`: the criteria text matcher (rules 1 and 3; lookups pass rule 2's fold).
- `criteriaIndex.ts`: texts filed by `collationIdentity`, the key the matcher compares.

Out of scope: SEARCH (a rule of its own, `search_fold.golden.json`), EXACT (binary), and a range cell
holding a digit as text (`'1`), which the criteria functions read with its apostrophe.

## Verification

- `tests/engine/test_collationExcel.ts`: every recorded collation case (fixture vendored from formulon).
- `tests/engine/test_textFold.ts`, `tests/engine/test_textCollation.ts`: kana and kanji both ways,
  Japanese equality against `Intl.Collator("ja")` at accent strength, the fold table property.
- `colfn_groupby_*` removed from `NOT_YET` in `test_groupByExcel.ts`.
- Old-vs-new differential over generated text; every changed result explained in the PR.
