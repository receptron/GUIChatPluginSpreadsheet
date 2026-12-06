# fix: a character outside the BMP counts as one (#698, #680 row 20)

## Goal

LEN, LEFT, RIGHT, MID, REPLACE, FIND and SEARCH count a character outside the BMP (emoji, CJK Extension B) as one character, and UPPER/LOWER leave such characters unchanged, as Mac and Windows Excel 365 do in formulon's goldens. The wildcard `?` matches one UTF-16 unit in criteria and lookups, as it already does in SEARCH.

## Approach

- `src/engine/functions/code-point-text-math.ts` (pure): `characterLength`, `unitOffsetOfCharacter` (character index → UTF-16 offset), `characterIndexOfUnit` (UTF-16 offset → the character it falls in), and `leftCharacters` / `rightCharacters` / `midCharacters` / `replaceCharacters` / `caseMappedInsideBmp` on top of them.
- `text.ts` routes LEN, LEFT, RIGHT, MID, REPLACE, UPPER and LOWER through them. FIND and SEARCH go through `locateCharacters`, which converts start_num to a UTF-16 offset, calls the existing `locateSubstring`, and converts the answer back. `locateSubstring` itself stays on UTF-16 offsets, because FINDB and SEARCHB call it with byte-derived offsets.
- `snappedCharCount` / `snappedWhole` (#670, #674) still read LEFT's and RIGHT's count; only the slicing changes.
- `textFold.ts` `wildcardMatcher` drops the regex `u` flag, so `?` (`.`) matches one UTF-16 unit. Nothing else in its pattern source depends on the flag (no `i`, no `\p{}`).
- Left as they are: the byte functions (ja-JP double-byte rules), PROPER, the 32767 cap of `&`/CONCAT, CODE.

## Rules not recorded, decided here

- A lone surrogate is one character (as `Array.from` reads it).
- A combining mark is a character of its own; grapheme clusters are not one character.
- A SEARCH match starting at the low half of a pair answers that pair's position.

## Verification

- Census harness over every recorded case (formulon mac-365-en_US, mac-365-ja_JP, win-365-ja_JP, IronCalc): old engine against new. No case that matched may stop matching.
- Function-level differential over generated strings mixing ASCII, BMP CJK, emoji, Extension B, combining marks and lone surrogates; every changed answer explained, counts stated.
- The fixed recorded cases go into `tests/engine/fixtures/astral-characters-excel.json`, with a test that runs them.
- Unit tests on the pure functions, normal and abnormal inputs, plus a generated comparison with an `Array.from` reading.
