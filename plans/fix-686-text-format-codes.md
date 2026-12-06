# fix: TEXT format codes Excel reads differently (#686, part of #680 rows 2 and 10)

## Goal

Make TEXT answer as Mac Excel 365 does for the format codes where formulon's en-US and ja-JP recordings agree, and leave the codes where they disagree as the engine reads them today.

## Locale

The plugin states no locale rule for TEXT. The byte functions follow ja-JP, but that is their own rule. Month and day names are English in both recordings. So a code is changed only where both locales record the same answer.

Kept as today, because the locales differ:
- `aaa`/`aaaa`, `e`/`ee`, `g`/`ggg`, `r`/`rr`
- Japanese colour names and `[色n]`, `G/標準`, `General`
- `[DBNum1-4]`
- full-width code characters
- the `*` fill

## Rules

- **Letters** (`formatCodeLetters.ts`): a letter that is no code in either locale is text.
  - Text letters are everything except `a b d e g h m n r s y`, any case. `a` and `aa` are also text, but from `aaa` on the run stays a code.
  - Full-width Latin letters stay codes.
  - The date reader writes text letters as literals. A number section made only of text letters and literals is written as it stands, with a `-` for a negative number that the section signs. A section of quoted literals alone takes no sign, as before.
- **Buddhist year**: `b`/`bb` give two digits and `bbbb` the year + 543.
- **Meridiem**: `上午/下午` is a meridiem.
- **Refused codes** (`formatCodeRefusal.ts`, TEXT only): TEXT answers `#VALUE!` for any value when the code has:
  - a bracket that is no colour, condition, `[$…]`, elapsed unit or `[DBNum]`. This covers colour names in other languages, `[Color57]`, `[u]` and `[€EUR]`.
  - two colours in one section
  - `n`
  - `G/` followed by anything but `標準`
  - a `/` with no date letter and no fraction around it
  - a `:` right before a placeholder
  - a text section holding a digit, a placeholder or a date part

  The cell display keeps its own fallback for these codes.
- **Empty format**: `TEXT(x,"")` is `""`.
- **Fractions** (`fractionLayout.ts`, shared with the display):
  - The fraction is the last continued-fraction convergent within the limit, computed in floating point. No semiconvergent: π under `??/??` is 1/7, while 0.99 is 98/99.
  - A `#` numerator after an integer that writes nothing takes no gap.
  - A zero fraction is written in full under `0` placeholders, as spaces under `?`, and otherwise as nothing.
  - A denominator pads on the left unless it holds `?`.
  - A written numerator (`0 1/8`) stays as written when the rounded fraction is not zero.
  - `%` scales the number.
  - The integer part is a number layout, so text can sit inside it (`# ##0 ?/?`).
  - A decimal point makes no fraction, so the `/` refusal answers `#VALUE!`.
- **Numeral systems** (`numeralSystems.ts`): the top byte of a `[$-NN000000]` in the first section picks the digits that every number section writes in. The digit tables are taken from the recordings.

## Verification

- Census rerun over the TEXT goldens, en-US and ja-JP: list the cases fixed, and check that no case that matched before stops matching.
- Whole recorded set, before and after.
- Differential: old `src` against new over generated numbers × format codes. Every changed answer is explained.
- Fixture `tests/engine/fixtures/text-format-codes-excel.json` with its test, plus unit tests for each new pure function in both directions.
- Browser check: cells formatted with fraction and other number formats.
