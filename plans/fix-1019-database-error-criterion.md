# Database functions: an error criteria cell matches that error (#1019)

Part of #680 (census ranking at f3ca663e, row 21, the DSUM cause).

## Problem

`=DSUM(A1:C5, "Sales", E1:E2)` with E2 holding `=Apple` (#NAME?) is 0 in Excel (Mac en-US, Mac ja-JP and Win
ja-JP agree). The engine answers `#NAME?`: a criteria cell's error became the function's answer. IronCalc's workbook
records the same (an `=NA()` among DCOUNT's criteria cells gives 0).

## Rule

A criteria cell under a field's label that holds an error matches the field cells holding the same error, as
COUNTIF reads an error criteria and as formulon models D-functions ("Excel 365 does not propagate an error
criterion"). It is the reading the engine already gives text naming the error (`"#N/A"`). The criteria argument's
own error (a reference that fails, no row below the labels) is unchanged.

## Approach

- `valueTest` (`src/engine/functions/database-math.ts`, pure) answers the error's matcher instead of the error.
- `database.ts`: `cellTest` and `criteriaAlternatives` lose the error branch that no longer happens.
- Matching the same error, rather than matching nothing, is not separated by the Excel recording (no error in its
  field); it follows formulon and COUNTIF (recommended option, recorded on #680).

## Verification

- census old vs new over every golden calling a D-function on the four targets.
- Old/new differential over generated D-function calls with error, text, number and blank criteria cells: every
  changed call has an error criteria cell, its old answer was that error, and its new answer equals main's answer
  with the error written as the text naming it.
- `tests/engine/test_databaseErrorCriteria.ts`: `valueTest` both ways, the recorded case, and a generated property
  against an independent count (seed printed).
