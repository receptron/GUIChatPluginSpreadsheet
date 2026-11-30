# feat: TEXT digit placeholders, scaling commas and exponent form (#278)

## Problem

TEXT's number section allowed one run of `0`/`#` with a prefix and a suffix. It declined, and
fell back to the bare number for, a phone layout (`(000) 000-0000`), `?`, the scaling comma
(`#,##0,`, `0.0,,"M"`) and exponent form (`0.00E+00`). It also wrote `0` under `#` for a number
below one (`#.00` → `0.50`, where Excel writes `.50`), dropped the point of `0.##` (Excel
writes `2.`), scaled by 100 only once for `%%`, and rounded with `toFixed`'s binary error (1.005 →
1.00).

## Change

- `src/engine/numberLayout.ts` (new, pure)
  - `readNumberLayout(masked)` reads a section into pieces: placeholders by part (integer, decimal,
    exponent), the point, the exponent marker and text. A comma between integer placeholders groups,
    one right after a placeholder scales by a thousand, and any other comma is text.
  - It declines fractions, a fill, `@`, brackets, grouping across text, and an exponent mantissa it
    cannot place (`.00E+00`, `00.0E+0`).
  - `writeNumberLayout(layout, magnitude)` rounds with `fixedText` (half away from zero at 15
    significant digits) and fills integer placeholders from the right, the first taking the
    overflow. Trailing decimal zeros under `#`/`?` become nothing or a space. Exponent form keeps
    one integer digit, or a multiple of the integer placeholders when the mantissa starts with `#`.
- `textFormat.ts` uses it in place of `parseNumberPattern` / `renderDigits`, which are removed.

## Verification

- A differential run of the old renderer against the new over generated codes of the shape the old
  one read (prefix, one core, suffix). Every difference falls into one of these intended changes: no
  `0` under `#`, the point kept, `%` counted per sign, and half-away rounding.
- `tests/engine/test_numberLayout.ts`: Microsoft's examples, both directions of every rule, and
  generated read-back properties (fixed and exponent forms).
