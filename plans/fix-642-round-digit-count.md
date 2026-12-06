# fix: ROUND family truncates its digit count (#642)

## Problem

ROUND, ROUNDUP, ROUNDDOWN and TRUNC used the digit count as an exponent as written, so `ROUND(2.567,1.9)` scaled by 10^1.9.

## Rule (formulon's reproduction of Excel, and its recorded Mac Excel 365 answers)

- The count is truncated toward zero.
- ROUND alone first snaps a count within 2^-22 of a whole number to it (`ROUND(1.23456,1.9999999)` is 1.23, `ROUNDUP(…)` 1.3).

## Change

- `src/engine/digitCount.ts`: `snappedToWhole`, `truncatedDigits`, `roundDigits`.
- `functions/mathematical.ts`: the four handlers read their count through it.

## Verification

- `tests/engine/test_digitCount.ts`: the rule both ways (NaN, infinities, tolerance edges), the recorded answers, and a generated property that a fractional count answers as its whole count does.
- Old vs new engine over generated ROUND/ROUNDUP/ROUNDDOWN/TRUNC formulas with whole counts (numbers, text, booleans, references, errors, ±308-place counts): identical on every one, three seeds.
