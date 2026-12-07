# TRIM removes and collapses the full-width space U+3000 (#894)

## Problem

The Mac ja-JP and Win ja-JP recordings show TRIM treating the full-width space U+3000 as a space. The engine keeps it (#466/#473, from Microsoft's TRIM page and the en-US recordings).

## Decision

This is a locale split, and it follows Mac ja-JP (the standing decision on #680). The engine has one locale, so the ja-JP rule applies everywhere, as in earlier splits (#876, #824). The en-US recordings of these cases are left unmatched on purpose. ko-KR, zh-CN and zh-TW record the same rule as ja-JP.

## Rule (from the recordings)

- A run of characters that are each a space (32) or U+3000, mixed in any order, is removed at the start or end of the text.
- Inside the text, such a run shrinks to its first character. `a 　b` keeps the space, `a　 b` keeps U+3000.
- Every other character is kept: NBSP, tabs and line breaks, as before.

## Approach

- Move the rule into its own pure file, `src/engine/trimSpaces.ts`, and import it from TRIM's handler.
- Update `tests/engine/test_trimSpaces.ts`: add the recorded cases, change the U+3000 expectation, and rewrite the generator's independent rule to cover the mixed run.

## Verification

- census old vs new over every golden calling TRIM (Mac en-US, Mac ja-JP, Win ja-JP, IronCalc): the ja-JP cases newly match. The en-US cases that only differ by U+3000 stop matching, and nothing else changes.
- Old vs new over generated texts: every changed answer contains U+3000 next to, or at the end of, a run of spaces.
