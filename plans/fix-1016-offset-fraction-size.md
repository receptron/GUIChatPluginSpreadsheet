# OFFSET: a fractional size below one counts as one cell (#1016)

Part of #680 (census ranking at f3ca663e, row 21, the OFFSET cause).

## Problem

`=SUM(OFFSET(C3,2,2,3,0.9))` is 60 in Excel (Mac en-US, Mac ja-JP and Win ja-JP agree): a width of 0.9 is one
column. The engine truncates it to 0 and answers `#REF!`.

## Rule (from the recordings)

A height or width is truncated toward zero (`1.7` is 1, recorded). When a size that is not 0 truncates to 0, it
counts as one cell, its sign kept (formulon's model; a size of -1 reaches back one cell, which is the same cell).
A size of 0 stays `#REF!` (recorded). Rows and cols are untouched.

## Approach

- `src/engine/referenceArithmetic.ts` (already the pure OFFSET/INDIRECT arithmetic): `offsetSize(size)` decides
  the size, and `offsetBounds` uses it for both height and width.
- No recording covers a negative fraction (`-0.5`); it follows formulon (recommended option, recorded on #680).

## Verification

- census old vs new over every golden mentioning OFFSET on the four targets: `sum_offset_frac_width` newly
  matches on each Excel target, none lost.
- Old/new differential over generated OFFSET calls (rows, cols, heights and widths as integers, fractions of
  both signs, 0, left out): every changed answer is a size strictly between -1 and 1 and not 0, now one cell.
- Tests in `tests/engine/test_offsetIndirect.ts`: the rule both ways, the recorded cases, and the generated
  property extended to fractional sizes (seed printed).
