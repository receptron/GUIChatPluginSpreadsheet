# fix #879: DECIMAL reads its text as Excel does

Part of #680. This is row 1 of the census refresh at f3ca663e.

## Rule (from the Mac en-US, Mac ja-JP and Win ja-JP recordings, which agree)

- Leading spaces are skipped: `" 1"` in radix 2 is 1, and `" "` and `"  "` are 0, the same as `""`.
  A trailing space is still a digit outside the radix, so `"1 "` and `"FF "` stay `#NUM!`.
- With radix 16 (after truncation, so 16.5 counts), a `0x` or `0X` prefix is skipped: `"0x1F"` is 31.
- Text longer than 255 characters is `#VALUE!`, not `#NUM!`. Spaces count toward the length, as they do in ARABIC.
- Unchanged: a radix outside 2 to 36, a digit outside the radix, a sign (`"+0"`, `"-0"`) and an
  overflowing value are all `#NUM!`.

Not recorded. These are decided here and named in the PR:
- The radix is checked before the length, as the current code already does.
- Spaces are skipped before the prefix (`" 0x1F"` is 31). A bare `"0x"` is 0, like empty text.
- Only U+0020 counts as a space. Other prefixes and suffixes LibreOffice skips (`x`, `h`, `b`) are not skipped.

## Design

- `src/engine/functions/decimalDigits.ts` (new, pure): `decimalDigitText(text, base)` returns the digits
  DECIMAL reads, or `#VALUE!` for text past the length limit.
- `decimalValue` in `numeral-math.ts` reads the digits through it. Nothing else changes.

## Verification

- Census old vs new over every golden that calls DECIMAL, on all four targets: the eight recorded cases
  newly match on each Excel target, and none stops matching.
- Differential: the old `decimalValue` copied verbatim beside the new one, over generated text (digits, letters,
  leading/trailing/inner spaces, `0x`/`0X`/`x` prefixes, signs, lengths around 255) and radixes (fractional,
  in and out of 2 to 36). Every changed answer must be one of the rule's three cases.
- Permanent test: the generator and the property (the new answer equals the old answer on the text with
  leading spaces and the prefix removed, unless the text is too long).
