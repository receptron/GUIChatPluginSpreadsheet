# fix: REGEXREPLACE replacement tokens and REGEXEXTRACT return_mode 1 as a row (#697, #680 row 13)

## Problem

Recorded Mac Excel 365 answers (formulon `text_regex`, en-US and ja-JP; Windows 365 ja-JP agrees):

- REGEXREPLACE read only `$1`, `${name}`, `$0` and `$$`; everything else was written as it stood.
  Excel reads a `$` layer and a backslash layer: `=REGEXREPLACE("abc","b","$&")` is `abc`,
  `\x{41}` is `A`, `\U\1\E` upper-cases group 1, and `$2` with one group is `#VALUE!`.
- REGEXEXTRACT return_mode 1 answers every match as a row (`{"123","456"}`, 1×2), not a column.

## Rule

`src/engine/functions/regexReplacement.ts` (pure): `parseReplacement(replacement)` reads the tokens.

- `$`: `$n` (one or two digits), `${n}`, `${name}`, `$name`, `$<name>` (a name only), `$&`, `` $` ``,
  `$'`, `$_` (even before a name character), `$$`.
- Backslash: `\1`–`\99`, `\g<n>`, `\g<name>`, `\n \t \r \e \a \f \v \b`, `\x` + one or two hex digits (as in a PCRE2 pattern), `\x{H…}`, octal
  `\0oo` or three octal digits, `\u \l \U \L \E`, `\Q…\E`, and a backslash before a character that is
  not an ASCII letter or digit is that character (PCRE2's rule; unrecorded).
- Anything else is an invalid token: a bare or trailing `$`, `$+`, `$<1>`, `\0`, `\g1`, `\k<…>`, an
  unknown letter, a trailing `\`, a code point that is a surrogate or past U+10FFFF.

`src/engine/functions/regexReplacementExpansion.ts` (pure): `expandReplacement(tokens, {subject, match})`
writes one match, or null for an invalid token or a group number / name the pattern lacks (an
unmatched group that exists writes nothing). `\u` / `\l` change the next character written; text
under `\U` / `\L` is changed as one run when it ends.

`src/engine/functions/regexReplacementCase.ts` (pure): each character to its one-character case form,
kept when that form is longer (ß); a capital sigma lowered alone is ς, and in a run it is ς unless a
letter or digit follows it.

`regexReplace` (regex-math.ts) parses once and is `#VALUE!` when a picked match fails to expand, so a
pattern that matches nothing, or an occurrence past the matches, leaves the text as it is.

`regexExtract` mode 1 answers `[matches]`, one row.

JavaScript can express every token here, since the expansion is written by hand; nothing is refused
for being inexpressible. The pattern side is unchanged.

The Excel-or-Sheets decision is kept: REGEXREPLACE and REGEXEXTRACT follow Excel's arguments and
replacement syntax; only REGEXMATCH is Sheets'.

## Out of scope

- `TYPE(REGEXEXTRACT(…,1))` and `TYPE(REGEXEXTRACT(…,2))` are 64 in Excel: a one-element array stays
  an array. The engine collapses any function's one-element array (`TYPE(SEQUENCE(1))`,
  `TYPE(ABS({1}))`), a general rule for a separate change.
- `${n:-text}` / `${n:+a:b}` (PCRE2 conditional forms): unrecorded, left `#VALUE!`.
- The sigma rule beyond the recorded runs (a sigma before punctuation or a non-ASCII symbol).

## Verification

- Unit tests of the three pure modules both ways, with generated replacements:
  `tests/engine/test_regexReplacement.ts`.
- The recorded cases that now match: `tests/engine/fixtures/regex-replacement-excel.json`, run by
  `tests/engine/test_regexReplacementExcel.ts`.
- Old against new over every recorded case: no case that matched stopped matching.
- Old against new over generated patterns, replacements, texts and occurrences: every changed answer
  has a backslash, a newly read `$` token, an invalid token, or a group the pattern lacks; REGEXEXTRACT
  changes only in mode 1, the same matches as a row.
