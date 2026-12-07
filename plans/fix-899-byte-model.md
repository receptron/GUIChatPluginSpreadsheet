# SEARCHB's `?` and the B functions' byte widths follow Mac ja-JP

Part of #680 (row 11); issue #899.

## Problem

- `=SEARCHB("?","漢ABC")` is 3 in both ja-JP recordings and 1 here. SEARCHB's `?` matches one
  single-byte character, so it passes over the kanji. The engine's SEARCH matcher lets `?` match any one character.
- `=LENB("â")` is 2 in Mac ja-JP and 1 here. The engine's byte rule (Shift_JIS double-byte set or a CJK
  block) is not the rule Mac Excel uses. formulon swept Mac Excel 365 ja-JP's LENB over every BMP code point
  (`tools/dbcs/lenb_widths.json`, Apache-2.0), and Latin-1 / Latin Extended-A letters count two bytes
  although cp932 has none of them, while U+0180 counts one. No cp932- or JIS-based rule gives both answers,
  so the existing JIS X 0208 table cannot express the widths.

## Change

- `src/engine/lenbWidths.ts` (new, data only): the BMP code points where Mac ja-JP's LENB width flips
  between 1 and 2, starting at 1 from U+0000, generated from formulon's sweep. A code point the sweep marks as
  never produced (noncharacters) takes its neighbours' width, as formulon's generator does.
- `src/engine/byteText.ts`: a BMP character's bytes come from that table (binary search over the toggles).
  It replaces the CJK block list and the runtime Shift_JIS set, so the engine keeps one byte model. Characters
  outside the BMP keep today's rule: one in the CJK extension planes is one double-byte character, and any
  other counts one byte for each UTF-16 unit.
- `src/engine/byteSearch.ts` (new, pure): SEARCHB's wildcard match over characters. Literal runs are folded
  as SEARCH folds them (searchFold.ts), `*` matches any run, and `?` matches one single-byte character.
  SEARCHB uses it. FINDB has no wildcards and is unchanged.
- README: the B-function paragraph describes the Mac widths and SEARCHB's `?`.

## Decisions (recorded on #680)

- Win ja-JP counts a character cp932 cannot write as one byte (`â` 1, `한글` 2). Mac ja-JP is the
  reference, so Win's `LENB("â")`, which matches today, stops matching.
- `?` matches one single-byte character, as formulon reads it. Two `?` do not match one double-byte character.
  No recording separates this from the "one byte, ending on a character boundary" reading.
- Win ja-JP's SEARCHB does not fold kana or width. This is the Win collation split, left out.

## Tests

- `tests/engine/test_lenbWidths.ts`: the toggles are sorted ascending and inside the BMP. Recorded Mac ja-JP
  LENB answers are reproduced. Every BMP code point outside the old rule's double-byte set or the new table's
  width 2 is listed by the old/new differential, and nothing else changes.
- `tests/engine/test_byteSearch.ts`: recorded SEARCHB cases. A generated property also holds: for a pattern without `?`,
  the byte search equals SEARCH's match converted to bytes, and `?` never matches a double-byte character.

## Verification

- census3 old vs new over every golden holding a B function.
- Old/new differential over every BMP code point for LENB, and over generated SEARCHB inputs.
