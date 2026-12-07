# Fix: SHEET/SHEETS of a non-reference, CELL("contents") of a blank, CELL("protect") (#887)

Part of #680.

## What Excel answers (recorded in every Mac locale, Win ja-JP and IronCalc's files)

- `SHEET(number)` and `SHEET` of an array are `#N/A` (the array is not lifted); text keeps its lookup.
- `SHEETS` of any value that is not a reference is `#N/A`.
- `CELL("contents", blank)` is `0`.
- `CELL("protect", cell)` is `1`.

The engine answered `#REF!`, `#REF!`, `""` and `#N/A`, following Microsoft's documentation where it
disagrees with the recordings.

## Change

- `workbook-info-math.ts`: a pure `sheetNumberOfValue(value, sheetNames)`: text → its sheet's number or
  `#N/A`; anything else → `#N/A`. SHEET routes a non-reference value through it.
- SHEETS of a value answers `#N/A`.
- `cell-info.ts`: contents of a blank cell is `0`; `protect` answers `1` (Excel locks every cell by
  default and this workbook cannot unlock one), leaving `width` as the one kept-nothing type.
- Unrecorded and decided by extension: `SHEET(TRUE)` is `#N/A`, as a number is.

## Verification

- Census old vs new over every golden touched by these functions; no case that matched may stop.
- Old/new differential over generated SHEET/SHEETS/CELL arguments; every changed answer is one of the
  rules above. The generator and the property stay as a permanent test.
