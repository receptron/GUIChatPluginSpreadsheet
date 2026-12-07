# fix: UPPER / LOWER / PROPER map one character to one (#846, part of #680)

## Problem

UPPER, LOWER and PROPER use JavaScript's full case mapping. Excel maps one UTF-16 unit to one unit,
so `UPPER("ß")` stays `ß`, and its Greek and Georgian rules differ from Unicode's. The recorded
cases are listed in #846; every recorded locale agrees, so there is no locale split.

## Rule (from the recordings)

1. Each BMP unit takes its Unicode simple case mapping. Where JavaScript's mapping of a single unit
   is longer than one unit, the simple mapping is read from a small table (`İ`→`i`, `ᾳ`→`ᾼ` and the
   other iota-subscript letters); a unit with no simple mapping stays (`ß`, `ﬁ`, `ŉ`).
2. Units outside the BMP are left as they are (unchanged from today for UPPER and LOWER).
3. Pairs Excel's table does not have: `ẞ` does not lower; Georgian Mkhedruli does not raise and
   Mtavruli does not lower.
4. UPPER drops the tonos of a Greek small letter (`ά`→`Α`, `ΐ`→`Ϊ`).
5. LOWER gives a capital sigma `ς` when no letter or digit follows it before the next white space
   or the end, otherwise `σ`.
6. PROPER lowers the text by rules 1–5, then raises (simple mapping, tonos kept) each letter that
   starts a word: a letter is a word start when the character before it is not a letter or a
   combining mark. A cased non-letter (`Ⓐ`, `ⅰ`) is lowered and does not continue a word.

## Scope

- In: one pure module `src/engine/excelCaseMapping.ts` with `excelUpper`, `excelLower`,
  `excelProper`; UPPER, LOWER and PROPER call it.
- Out: comparisons (`=`, SEARCH, criteria, MATCH, sorting) already fold one character to one in
  `textFold.ts` / `textCollation.ts` and match their recordings. REGEXREPLACE's `\U`/`\L` keep their
  own module: their recorded sigma rule differs (`\LΑΣ(\E` would be final there).
- Unrecorded, chosen by the nearest recorded rule: capital Greek letters with tonos under UPPER
  stay; polytonic Greek takes its simple mapping; case pairs added to Unicode after `ẞ` other than
  Georgian keep the simple mapping.

## Proof

- census2 old vs new over every target.
- Old/new differential over every BMP unit, each alone and in context, plus astral samples; every
  changed answer is assigned to one of rules 1–6.
- Permanent test: the generator over every BMP unit with the properties "output length in UTF-16
  units equals input length" and "astral characters pass unchanged", plus the recorded cases.
