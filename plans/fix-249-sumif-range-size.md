# fix: SUMIF / AVERAGEIF read a value range of another size as Excel does (#249)

SUMIF's sum_range and AVERAGEIF's average_range were paired with the criteria range cell by
cell as written, so a shorter range (`B1`, `B1:B2`) left later matches out. Microsoft's pages:
the cells summed start at the value range's top-left cell and take the criteria range's size
and shape.

- `alignedRange.ts` (pure): `alignedValueRange` resizes a plain reference (a cell or a range,
  perhaps on another sheet) from its top-left cell to the criteria range's rows and columns.
  A whole column, a name or an expression is left as written.
- `readConditionalRanges` (statistical.ts), which SUMIF and AVERAGEIF share, reads the value
  range through it. SUMIFS and AVERAGEIFS keep answering #VALUE! for ranges of different sizes.

A value range the same size as the criteria range resizes to itself, so those answers do not
change.

Verification: `tests/engine/test_alignedRange.ts`.
