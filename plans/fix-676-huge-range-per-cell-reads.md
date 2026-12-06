# fix: criteria, COUNTBLANK and a table answer over a range covering most of the sheet (#676)

## Problem

#677 bounded the reads that skip blank cells (SUM, AVERAGE, COUNTA, …) to the part of a range inside
the sheet. The reads that keep one entry per cell still list the whole area as written:

- the COUNTIF family (`COUNTIF`, `SUMIF`, `AVERAGEIF`, `COUNTIFS`, `SUMIFS`, `AVERAGEIFS`, `MAXIFS`,
  `MINIFS`) reads each criteria and value range with blanks kept;
- `COUNTBLANK` reads its range with blanks kept;
- a cell formula answering a table (`=B2:D1048576`, `=1+B2:XFD1048576`, `=ABS(C2:D1048576)`) builds
  every element before the calculator finds the table cannot spill.

`=COUNTIF(B2:XFD1048576,"")` and `=COUNTBLANK(C2:XFD1048576)` run out of memory; `=ABS(C2:D1048576)`
takes many seconds before answering `#SPILL!`.

## Rule

Excel bounds this work by the used range. Every place of a range past the sheet (as written and as
calculated) is blank: it holds no formula and no spill, and reading it notes nothing.

- **Sparse read** (`getSparseRangeValues`, `rangeReading.ts`): for a range reaching past the sheet,
  the cells inside it, each read as `getRangeValuesKeepingBlanks` reads it, with its place in reading
  order, and the area's size. Null for a range inside the sheet, which keeps the read it has today.
- **`sparseCells.ts`** (pure): the counting over such a read.
  - COUNTBLANK = size − the kept cells that are not blank.
  - COUNTIF / COUNTIFS: the places some range keeps a cell at are tested; every other place is blank
    in all ranges, so it meets every condition or none, and is counted arithmetically.
  - SUMIF / AVERAGEIF: only places where the criteria range or the value range keeps a cell can add a
    value. SUMIFS / AVERAGEIFS / MAXIFS / MINIFS: only places where the value range keeps a cell.
  - Ranges of different sizes still answer `#VALUE!` where they did.
- **A huge table answer** (`spillRefusal.ts`, pure; `hugeTableAnswer.ts`): a table answered by the
  cell's whole formula with more cells than a function may build (`MAX_TABLE_CELLS`, SEQUENCE's
  limit) is first checked against the sheet from its shape alone: past the edge, or over a cell
  holding something. When it cannot spill the cell answers `#SPILL!` (the answer it had) without
  building it, with the same error reported. The cells of its ranges inside the sheet are read first,
  as building it would read them, so loops through them are still found.

The dense paths stay as they are: a range inside the sheet, and a table no larger than
`MAX_TABLE_CELLS`, are read and built exactly as before.

## Verification

- Differential: engine at main vs this branch over generated workbooks (mixed generator with token
  soup, strict syntax, range chains and huge ranges; a generator of normal-sized areas larger than the
  data, which takes the sparse paths), whole `calculateWorkbook` results compared.
- `tests/engine/test_sparseCells.ts`, `test_spillRefusal.ts`: the rules both ways, including generated
  ranges compared with counting over the dense list.
- `tests/engine/test_hugeRangeReads.ts`: time-bounded cases for each read.

## Left out

- `getRangeGrid` (D-functions, TRANSPOSE, SORT, INDEX over a table, …) still lists the whole area: its
  callers need every position, and a D-function's computed criteria is evaluated per record, so blank
  records past the sheet are not alike.
- A huge table nested in a function (`=SUM(1+B2:D1048576)`) is still built: only the cell's whole
  answer is known to need spilling.
