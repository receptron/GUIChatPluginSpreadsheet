# fix #1184: a number written as text is one number everywhere

## Problem

A cell written as text that spells a number (`"15"`, `"1,200"`, `"25%"`) was read as that number
by every formula (SUM counted it, ISTEXT was FALSE), but the calculated grid kept the text. So the
grid, the reply's note ("SUM skips it"), `explain`, the data profile and the Excel/CSV download all
described a cell the formulas did not see.

## Decision (asked and answered on the issue)

- **Read it as a number.** The cell is entered the way a date written as text already is (#545):
  `preprocessWrittenText` turns it into the number formulas read, in the format that shows it as
  written (`"1,200"` -> `1200` in `#,##0`, `"25%"` -> `0.25` in `0%`). When no format of the
  text's shape writes it back exactly (`"1e3"`, `"+4"`, `".5"`), it shows in General.
- **A code is text everywhere.** A leading zero (`"007"`) or more digits than a double keeps
  (a 20-digit ID) would be lost as a number, so such text stays text in the grid AND in formulas:
  SUM skips it and ISTEXT is TRUE. This matches what CSV import already did.

## Changes

- `src/engine/codeText.ts` — `isCodeText`, the code rule, moved out of `src/core/csvCells.ts`
  so CSV import and the engine share it.
- `src/engine/writtenNumber.ts` — the number and format a text entry reads as.
- `src/engine/writtenEntry.ts` — date first, then number: the one order the calculation, the Excel
  download (`src/vue/xlsxCells.ts`) and the profile's date test (`src/core/dataProfile.ts`) ask.
- `src/engine/sheetPreparation.ts` — `preprocessDates` becomes `preprocessWrittenText`.
- `src/engine/calculator.ts` — `getRawValue` leaves a code as text.
- `src/core/textNumbers.ts` and its note are removed: there is no longer a cell it describes truly.
- README: Excel values, CSV typing, the removed note.

## Known gap, left as is

A cell in the Text format (`f: "@"`) keeps its text in the grid, but a formula still reads its
number (`getRawValue` does not look at the format).

## Verification

- Old main beside this branch over generated sheets (written texts, codes, formats; range and
  single-cell formulas): every difference in a formula answer is in a formula that reads a code.
- `tests/engine/test_writtenNumber.ts` keeps the generator and the property: the grid holds what
  `A1+0` reads, shown as written when a format writes it back, and a code is text to ISTEXT.
