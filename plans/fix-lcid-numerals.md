# Locale tag numeral systems (#927, part of #680 row 9)

## Rules (from formulon's locale_tokens recordings)

1. The numeral systems 0x1B–0x27 of a `[$-NN000000]` tag are the `[DBNum1]`–`[DBNum4]` numerals of
   ja-JP (1B–1D), zh-CN (1E–20), zh-TW (21–23) and ko-KR (24–27). One table of numeral styles serves both.
   - Japanese: no 1 before 十百千 (DBNum2 writes it), no mark for skipped places.
   - Chinese: a 1 before every unit, the zero digit once for each run of skipped places inside a number
     (`一百○一`, `一十万○一百`), none for a skipped group of four or trailing zeros.
   - Korean: a 1 before every unit, no mark. DBNum3 of ko-KR is ja-JP's.
   - In a clock field (not elapsed) DBNum1 and the hangul system leave out the 1 before 十 (`十`, `십`); DBNum2 keeps it; DBNum3 writes digits.
2. A tag's numeral system writes General and date/time fields too:
   - General: the General display text; place units for a plain decimal under a CJK system, else digit by digit.
   - Date fields: as `[DBNum]` writes them under a CJK system; digit substitution otherwise (`b` once).
3. `b` under any locale tag is the Gregorian two-digit year, unless the tag's language is Thai.
4. A `[DBNumN]` in a section that is not the first and has no tag of its own reads in the first section's
   tag language: ja keeps ja-JP, zh/ko their DBNum, any other language writes ASCII. In the first section, or
   with its own tag, or with no tag in the first section, it keeps the ja-JP reading.

## Not changed
- en-US reading `G/標準` as a date code (locale split, follows Mac ja-JP); Win's `¥` for `\`.
- Calendars under a tag other than `b` (`e`, `yyyy` under `[$-30411]`): row 15.

## Proof
- Census old vs new over the three locale_tokens targets.
- Old/new differential over generated format codes and values (TEXT), every changed answer explained by a rule above.
