# fix: TRIM removes only the space character (#466)

## Problem

TRIM is JavaScript's `trim()` and a `\s+` collapse, so it treats every whitespace character as a space:

- the non-breaking space (160), tabs and the full-width space (12288) are stripped from the ends and collapsed inside;
- a line break inside the text becomes a space, and two in a row become one.

Microsoft's TRIM page: TRIM removes the 7-bit ASCII space (32) from the ends and leaves one space between words; it does not remove the non-breaking space.

## Change

- `text-characters-math.ts`: `withoutExtraSpaces(text)`, pure. It drops spaces (32) at both ends and keeps one of each run of them inside. Every other character, the non-breaking space, tabs and line breaks among them, is kept as it is.
- `text.ts` `trimHandler` answers it.

## Scope

- Checked: CLEAN already removes exactly the characters 0–31, keeping 127 and 160, as Microsoft's CLEAN page says.
- TRIM is the only function with this rule.

## Tests

`tests/engine/test_trimSpaces.ts`:
- the issue's cases, plus line breaks;
- a generated property over texts mixing spaces, other whitespace and letters: the answer is the text split on spaces, empty pieces dropped, joined by one space.
