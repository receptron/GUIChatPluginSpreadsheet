# fix: database functions, TRANSPOSE, SORT, the matrix functions and AND/OR over a range covering most of the sheet (#676)

## Problem

#677 and #684 bounded the aggregates, the criteria functions, COUNTBLANK and a table the cell's whole
formula answers. The functions that read a range through `getRangeGrid` or as a whole table still
list every cell of it: `=DSUM(Sheet2!A1:XFD1048576,"v",Sheet2!A1:A2)`, `=TRANSPOSE(C2:XFD1048576)`,
`=SORT(C2:XFD1048576)`, `=MMULT(Sheet2!A1:XFD1048576,1)` and `=AND(Sheet2!A1:XFD1048576)` run out of
memory.

## Rule

Every place of a range past the sheet (as written and as calculated) is blank, holds no formula, and
reading it notes nothing (#684). `getSparseRangeValues` reads such a range as its cells inside the
sheet at their places; it now also gives the range's width, so the cells can be put back in rows.

- **Database functions** (`DSUM`, `DAVERAGE`, `DCOUNT`, `DCOUNTA`, `DGET`, `DMAX`, `DMIN`,
  `DPRODUCT`, `DSTDEV`, `DSTDEVP`, `DVAR`, `DVARP`): the database is its rows inside the sheet, its
  label row as wide as the range, and a count of blank records below them. The criteria range is its
  rows inside the sheet and, when any row lies past it, one blank row (which, like any blank criteria
  row, lets every record through). A blank record past the sheet meets the criteria or not as one
  blank record does, unless a computed criteria (a formula under a label naming no field) is tested
  per record: then the blank records are listed and tested one by one, as before. A blank record adds
  nothing to a field's values; it counts for `DCOUNT` with the field left out and for `DGET`.
- **TRANSPOSE, SORT** as the cell's whole formula over one range: the table's shape is known before it
  is built (TRANSPOSE swaps it, SORT keeps it). When the sheet refuses it (`refusesTable`, #684), the
  cell answers `#SPILL!` unbuilt, after reading the range's cells inside the sheet (and, for SORT,
  after its other arguments and their checks, which answer first).
- **MMULT, MINVERSE, MDETERM**: a blank cell is `#VALUE!` and an error cell comes first; a range past
  the sheet has a blank place, so it answers its first error inside the sheet, or `#VALUE!`.
- **AND, OR, XOR**: a range's blank cells are skipped; one past the sheet reads its cells inside it.

A range inside the sheet keeps the read it has today.

## Verification

- Differential: engine at main vs this branch over generated workbooks (`tests/engine/gridReadGenerator.ts`)
  whose formulas call these functions over normal-sized ranges, inside and past the data, with
  labelled tables, computed criteria and TRANSPOSE near the right edge; whole `calculateWorkbook`
  results compared.
- `tests/engine/test_gridReadsGenerated.ts`: the property that outlives the differential — each
  generated formula answers the same over the sheets as written (sparse read) and over the same
  sheets written out with blank cells so every range lies inside them (dense read).
- `tests/engine/test_sparseRows.ts`: the pure rules (`sparseRows.ts`, `databaseTables.ts`) both ways,
  with generated sparse reads compared against the dense grid.
- `tests/engine/test_hugeGridReads.ts`: each function over areas to `XFD1048576`, with a time bound.
- Each new test was checked by breaking the rule it pins (`blankRecordsMeeting`, the blank criteria
  row, the padded labels, the computed-criteria listing, the matrix error, the turned shape, the SORT
  key check, DGET's blank matches) and seeing it fail.

## Left out

- A huge table nested in a function (`=SUM(1+B2:D1048576)`, `=SUM(TRANSPOSE(C2:XFD1048576))`), and a
  huge TRANSPOSE or SORT that fits and spills, are still built element by element: their answers need
  a table whose blank places stand for many cells, which no function takes today.
- A computed criteria over a database reaching past the sheet is still tested record by record.
- SUMPRODUCT, SUMX2MY2 / SUMX2PY2 / SUMXMY2, SERIESSUM, IMSUM / IMPRODUCT and the other table readers
  (LINEST, FORECAST.ETS, the reshape and profile functions) still read the whole range.
