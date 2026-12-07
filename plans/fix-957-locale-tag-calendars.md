# Calendars chosen by a locale tag (#957, part of #680 row 15)

## Rules (formulon's locale_tokens recordings; locale splits follow Mac ja-JP)

1. A hex LCID's bits 16–23 pick a calendar, which decides how `y`, `e`, `g` and `r` write and whose
   month and weekday names `mmmm`/`dddd` write (`AM/PM` keeps the tag language's markers):
   - 0: the Japanese era for `e`/`g`/`r` when the tag names Japanese or no region (`0`, `1`,
     `[$-D000000]`); else the Gregorian year. Names of the tag's language.
   - 1: Gregorian, names of the tag's language. 2: Gregorian, English names.
   - 3: the Japanese era; `y`/`yy`/`yyyy` write the era year padded to two digits. Names of the tag's language.
   - 4 (Taiwan): `y`, `e` and `r` write the four-digit Gregorian year (`b` stays as under any tag), `g` nothing; Chinese names (`三月 星期二`).
   - 5 (Korean): `y` the Tangun year (Gregorian + 2333), `e` the Gregorian year, `g` nothing; ja-JP names.
   - 7 (Thai): `y` the Buddhist year (Gregorian + 543), `e` the Gregorian year, `g` nothing; the tag's names.
   - any other: Gregorian, ja-JP names.
2. A language tag: Japanese or a language not covered (`ZZZ`) keeps the Japanese era; a covered
   language (`fr`, `th-TH,107`, `en`) writes `e` and `r` as the Gregorian year and `g` as nothing.
3. Under the Gregorian reading `r` and `rr` write the four-digit year.
4. `[$-ja-JP-x-gannen]`: an era year written right after an era name (`ggge`, `rr`) writes its first
   year as `元`; `e` alone and a `[DBNum]` section keep the digit.
5. TEXT refuses a locale tag that is malformed (`[$--411]`, `[$-€-407]`, `[$-ja-JP,]`, a private
   `x-sysdate` after a language) and two locale tags in one section.

## Not changed
- Mac en-US (`r` as text, `e` the year under an unknown tag) and Win ja-JP's names under calendars 5/7: locale splits.
- `B1`/`B2` and Hijri calendars: no recording.

## Proof
- Census old vs new over every target and golden, none lost.
- Old/new differential over generated tags, codes and dates (TEXT), each changed answer explained by a rule above;
  the generator and its property kept as a test.
