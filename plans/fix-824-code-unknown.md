# CODE of a character outside both tables answers 95

Part of #824 (decision 18 on #680).

## Problem

CODE answers 63 (`?`) for a character that neither Windows-1252 nor JIS X 0208 holds (an emoji, Hangul,
a cp932 extension). Mac Excel, en-US and ja-JP, records 95 (`_`) for these; Windows ja-JP records 63.
Locale splits follow Mac ja-JP, so the answer becomes 95.

## Change

- `src/engine/functions/text-characters-math.ts`: the named constant for an unmappable character becomes 95.
  Windows-1252 at 128–255 and the JIS X 0208 range are untouched.
- README: say what CODE answers for such a character.

## Tests

- Unmappable characters answer the recorded value: astral (emoji), Hangul, cp932 extensions,
  half-width katakana, an undefined Windows-1252 slot, and a lone surrogate (reachable through MID on an
  astral character split by UTF-16 functions).
- Every mappable character keeps its code: a generated sweep over code points compares the new answer
  with the old rule (the old answer unless it was 63 for a non-`?` character).

## Verification

- Census over every golden with a CODE formula (Mac en-US, Mac ja-JP, Win ja-JP), before and after.
