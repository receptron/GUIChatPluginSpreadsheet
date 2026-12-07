# ROW/COLUMN of a value array, ROWS/COLUMNS of a scalar (#871, part of #680)

## Rule (from the Mac 365 en-US / ja-JP and Win 365 ja-JP recordings)

- ROW and COLUMN given an argument that names no reference — an IF, CHOOSE or calculation answering
  values — answer in the value's shape: each error element stays its own error, every other element is
  `#VALUE!`. An argument that names a reference (`IF(TRUE,A1:C1)`, `INDIRECT("B:D")`) keeps answering
  its positions.
- ROWS and COLUMNS of a value that is neither a reference nor a table count the one cell it fills: 1.
  An error value is the answer.
- An argument written as a reference the engine cannot bound (a reference across sheets) or as a
  union keeps its current answer.

## Change

- `src/engine/valueArgument.ts` (pure): `valuePositions(value)` and `valueArea(value)`.
- `functions/lookup.ts`: ROW/COLUMN evaluate a value argument and answer `valuePositions`; ROWS/COLUMNS
  answer the size of `valueArea`.
- `functions/reference-math.ts`: `spansSeveral` also says a ROW/COLUMN call may answer a table when its
  argument may (so the element answers reach ERROR.TYPE, INDEX, SUM and spill).

## Left out

IronCalc `ROW_COLUMN!L22` (`COLUMN(INDIRECT("05:05"))` recorded as 1): an implicit-intersection answer
of a workbook formula stored without dynamic arrays; in a dynamic-array sheet the spill is blocked by
M22 and Excel 365 answers `#SPILL!`, as the engine does. Not a defect.

## Proof

- census over the touched goldens, old vs new (no regressions);
- old/new differential over generated IF/CHOOSE/INDIRECT argument shapes × error positions × readers
  (ROW, COLUMN, ROWS, COLUMNS, ERROR.TYPE, INDEX), every change explained by the rule;
- permanent test: the generator and the property it checks.
