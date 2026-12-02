# INDEX with a row or column of 0 answers the reference it picks (#501)

## The defect

INDEX's reference form answers a reference. `INDEX(B2:B4,0,0)` is B2:B4, `INDEX(A1:B3,0,2)` is B1:B3 and `INDEX(A1:B3,2,0)` is A2:B2: Microsoft's INDEX page says a row or column of 0 returns the whole column or row.

#493 made a function that reads the reference itself (ROW, COLUMN, ISREF, CELL, SHEET, FORMULATEXT, ISFORMULA, and a LET name, #497) follow an INDEX call to the cell it picks. It does so only when one cell is picked. An area picked with a 0 is left as a value:

- `ISREF(INDEX(B2:B4,0,0))` is FALSE;
- `ROW(INDEX(A1:B3,2,0))` and `COLUMN(INDEX(A1:B3,0,2))` are #VALUE!;
- `CELL("address",INDEX(A2:B3,0,0))` is #VALUE!.

## The rule

Where a function reads the reference an argument names, an INDEX call answers the rectangle it picks, one cell or more. The function then reads it as it reads that rectangle written.

Where INDEX ends a range (`A1:INDEX(…)`), nothing changes: only a one-cell pick is joined to the range there, as now. A rectangle at a range end is the separate question "a range end that is itself a range", left out in #493.

## Where

- `referenceCalls.ts`: `indexReference` takes which picks it answers, one cell or any area. `indexCallReference` passes it on, one cell by default.
- `functions/chosenArgument.ts`: `calledReference`, behind `referenceNamedBy`, asks for any area.

## Left out

`INDEX(A3,0,0)&"!"` and `INDEX(A1:A3,3)&"!"` with A3 empty give `0!`, and `ISBLANK(INDEX(A1:A3,3))` is FALSE.

That is an empty cell picked by INDEX read as its value 0, for every INDEX pick, not only for one with a 0. It is filed on its own.

## Tests

`tests/engine/test_indexZeroReference.ts`:

- the issue's formulas verbatim;
- whole row, whole column and whole area, on this sheet and on another;
- through IF, CHOOSE and LET;
- an index past the area is still #REF!;
- a range end keeps answering as now;
- a generated check: for INDEX(area, r, c) with r or c 0, each reference reader answers what it answers for the rectangle written.
