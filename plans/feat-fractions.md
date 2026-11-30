# feat: fractions in TEXT and the cell display (#286)

## Change

- `src/engine/fractionLayout.ts` (new, pure)
  - `readFractionLayout` reads a masked section of the shape
    [text][integer placeholders, grouping allowed][text] numerator `/` denominator [text].
    The denominator is placeholders or a written number from 1.
  - `closestFraction(value, limit)` takes the last continued-fraction convergent within the limit,
    or the closer semiconvergent past it.
  - `writeFraction` writes a mixed or improper fraction: the numerator lined up on the right and the
    denominator on the left. A fraction that rounds to 0 leaves spaces, and one that rounds to a
    whole carries into the integer.
- `textFormat.ts`: a section that is no digit layout is tried as a fraction.
- `formatter.ts`: a cell's code with a placeholder before `/` is read by TEXT's reader.

## Verification

- `tests/engine/test_fractionLayout.ts`: shapes, alignment, written denominators, carries, declines,
  TEXT and the display, and a generated brute-force check that the fraction is the closest in bounds.
- A differential of the display against main: only codes with a placeholder before `/` change.
