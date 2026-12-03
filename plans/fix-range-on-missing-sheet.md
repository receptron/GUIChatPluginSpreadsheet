# Fix: a range on a sheet that does not exist (#527)

## Problem

`=Nope!A1` is `#REF!`, but where a function reads a range the missing sheet reads as empty:
`=SUM(Nope!A1:A2)` 0, `=COUNTA(Nope!A1:A2)` 0, `=COUNTIF(Nope!A1:A2,1)` 0, `=AVERAGE(Nope!A1:A2)`
`#DIV/0!`, `=ROWS(Nope!A1:A2)` 2, and the same through `INDIRECT("Nope!A1:A2")`. A typo in a sheet name, or
a sheet an agent renamed or removed, answers 0 silently.

## Rule

A reference to a sheet that does not exist is `#REF!` wherever it is read, as a single cell already is.

## Design

- `rangeReading.ts`: `collectRangeValues` (the numeric, raw and blank-keeping reads) and `countFilledCells`
  throw `#REF!` for a sheet that does not exist, as `getRangeGrid` and the single-cell read already do. Every
  handler that reads a range's values goes through them, so SUM, COUNTA, COUNTIF, AVERAGE, TEXTJOIN and the
  rest answer `#REF!` without a change of their own.
- `rangeArguments.ts`: at a range place, a reference (written, or named by a call such as INDIRECT or
  INDEX) to a sheet that does not exist is `#REF!`, so ROWS, COLUMNS, ROW, COLUMN, INDEX and OFFSET, which
  measure a reference without reading it, answer it too. The workbook's sheet names are injected through
  `RangeReading`; with none known (an evaluator used alone) nothing changes.

## Left out

- Functions outside the range places that read only the reference (ISREF, SHEET, CELL, ISFORMULA) answer
  as on main.
- Whether `ISERROR` and the like should see the `#REF!`: a single missing cell already answers `#REF!`
  through them on main, and a range now does the same.

## Verification

- The issue's table, the INDIRECT form, a quoted name and a name in another case (which exists).
- A generated property: for each function reading a range, a reference to a missing sheet answers `#REF!`
  where the same reference to an existing sheet answers anything else; existing sheets answer as on main.
- Differential main vs branch over generated formulas: every changed answer is `#REF!`, and each names a
  missing sheet.
