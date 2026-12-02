# Byte-counting text functions and width conversion (part of #468)

LENB, LEFTB, RIGHTB, MIDB, FINDB, SEARCHB, REPLACEB, ASC, DBCS, JIS and PHONETIC answer `#NAME?` today.

## Which bytes

Excel counts a double-byte character as two bytes only when a double-byte language is the default one; otherwise each B function answers as the function without B. Google Sheets always counts double-byte characters as two (`LENB("熊本")` is 4, `LENB("Aeñ")` is 3). A workbook here has no language setting, and the B functions matter only where double-byte characters are, so they count as Excel with Japanese as the default language does, which is also what Google Sheets answers for its examples.

- **The rule (`src/engine/byteText.ts`, pure):** a character is two bytes when Shift_JIS (as the WHATWG decoder reads it, Windows' code page 932) writes it in two bytes, or when it is in a CJK block (Hangul, CJK ideographs, kana, CJK symbols and punctuation, full-width forms), as LibreOffice's `IsDBCS` reads it. Half-width katakana are one byte. Any other character counts as many bytes as LEN counts it characters, so LENB is LEN for text without double-byte characters.
- **A cut through a double-byte character:** LEFTB, RIGHTB and MIDB put a space for the half that falls inside the count, as LibreOffice does. Google Sheets' MIDB example keeps the character instead; listed in the PR.
- MIDB is RIGHTB of LEFTB; REPLACEB is LEFTB before the start, the new text, and RIGHTB of what follows the replaced bytes.
- FINDB and SEARCHB take a start in bytes and answer the match's byte position. A start inside a double-byte character starts at the next character.
- The checks on a count and a start are those of LEFT, MID, REPLACE, FIND and SEARCH.

## Width conversion

- ASC turns full-width ASCII letters, digits and symbols, the ideographic space, full-width katakana and the katakana punctuation into their half-width forms; a voiced katakana becomes two half-width characters (`ガ` → `ｶﾞ`). Everything else, hiragana and kanji included, stays.
- DBCS and JIS (its Japanese name) do the reverse, joining a half-width katakana and its voiced mark into one character.
- PHONETIC answers the text of the reference's top-left cell. Readings are not stored here, and Excel answers a cell's own text when it holds none; a number or a blank answers "".

## Tests (`tests/engine/test_byteText.ts`)

- Google's documented examples, and Microsoft's for LENB, LEFTB, MIDB, FINDB and REPLACEB.
- The rule: CJK, kana, full-width forms and Shift_JIS symbols are two bytes; ASCII, Latin, half-width katakana and emoji count as LEN counts them.
- Generated properties: without double-byte characters each B function answers as the function without B; LEFTB and RIGHTB of the same count never exceed the count in bytes; ASC of DBCS of ASCII text is the text.

## README

The new names join the Text list.
