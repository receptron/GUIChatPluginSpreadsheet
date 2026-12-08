# Row-by-row SUMPRODUCT reads through loops and traced calculations (#1129, part of #676)

## Problem

A SUMPRODUCT over an expression of full-height ranges standing inside its own range (a circular
reference, answered `#REF!`) took far longer than the same sheet without the loop, and so did every
formula reading that range. #1126's row-by-row read was taken only when reading every tall range
"calculates nothing": no read traced, no table pending, every formula in the range answered. A loop
breaks that in every calculation of the sheet: the circular formula is being calculated while it reads
its range, a formula reading the range before the circular cell's turn finds it unanswered, and once a
loop closes the sheet is calculated several times more, the traced ones refusing every shortcut. Each
refusal evaluated the expression over every row of the sheet.

## Rule

The cut evaluation reads the cells above the cut in the order the full evaluation would: it calculates
the formulas there, notes the traced reads and closes loops exactly as the full one does. What the full
evaluation does besides is read the rows below the cut, and those hold no formula, no spilled cell and,
with no table pending, nothing a read could calculate. So the conditions needed are:

- before: every tall range names a sheet, no table still to be calculated could spill into it, and the
  rows from the cut down are blank past the sheet (as before, minus "answered" and "not traced");
- after the cut is read: the sheet still ends where it did, since a formula calculated on the way could
  have spilled below the cut. Otherwise the full evaluation runs, as before.

## Proof

- Old/new differential (`calculateWorkbook` JSON compared whole, `Math.random` seeded alike) over the new
  `tests/engine/loopingRowLocalGenerator.ts` (SUMPRODUCTs moved or copied into their own ranges, readers
  of them, tables in the range columns, loops through another sheet) and over the row-local, shared-element,
  kept-read, spill-read and grid-read (plain and crowded) generators.
- Permanent test: `test_loopingRowLocalGenerated.ts` — formula answers, errors and loops equal to the same
  sheets written out with blank cells (the full read).
- Full suites, single-sheet census old vs new on the four targets, `yarn bench` old vs new, mutation check.

## Left out

The other #676 items: ordering criteria (#559), full-height FILTER / SORT / TAKE and the fractional
SUMPRODUCT filler.
