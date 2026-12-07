# fix: a range written past the sheet's data is read without visiting its blank places one by one (#676)

## Problem

Earlier changes for #676 bounded the reads whose answer needs only the cells holding something
(aggregates, COUNTA, criteria, COUNTBLANK, the database and matrix functions, SUMPRODUCT). The reads
that keep one entry per cell still visit every place of the range: `collectRangeValues` reads each
place through the cell reader, and `getRangeGrid` lists one coordinate object per place first. So:

- a lookup over a full-height column written cell to cell (`MATCH(x,$B$1:$B$1048576,0)`,
  `VLOOKUP`, `XLOOKUP`, `XMATCH`, `LOOKUP`) reads a million cells one by one on every call; a sheet with
  a few hundred such lookups takes minutes, where the same lookups over `$B:$B` answer at once;
- `CONCAT(B1:XFD1048576)` and `TEXTJOIN(",",TRUE,B1:XFD1048576)` list billions of cells and run out
  of memory;
- the table readers built on `getRangeGrid` (TAKE, CHOOSECOLS, SORT, UNIQUE …) pay the same per-place
  cost over a full column.

A whole-column reference is fast because it is rewritten to the sheet's data (`wholeReferences.ts`).
That rewrite cannot be reused for a range written cell to cell: its shape is part of the answer
(`ROWS`, `COUNTBLANK`, the position a lookup answers, `#SPILL!`), and a whole-column reference cut to
the data already answers some shape-dependent formulas differently from Excel (`ROWS(1+B:D)`).

## Rule

Every place of a range past the sheet, as written and as calculated (after the spills that could reach
the range are calculated), is a blank cell: it holds no formula, nothing can spill there, and reading it
notes nothing for loop finding. So all such places read alike.

- `areaRuns(area, reach)` (new, pure, `src/engine/areaRuns.ts`) cuts an area into runs in reading
  order: the cells of one row inside the grid, and counts of consecutive places past it. Its cost
  follows the rows inside the grid, not the rows the area covers.
- `collectRangeValues`, for an area reaching below the grid's rows, reads the cells of each inside run
  as before, and fills each run past the grid with the value one such place reads (`""` for the blank-keeping read, the reader's blank value for
  the raw read, nothing for the reads that skip blanks). The list it answers is the one it answered
  before, element for element. An area whose rows all lie in the grid's rows is read cell by cell as
  before: listing runs there costs more than it saves (`yarn bench wholeColumns`).
- `getRangeGrid` puts that list back in rows by the area's width instead of listing coordinates.
- CONCAT and TEXTJOIN read a range reaching past the sheet as runs (`functions/textRuns.ts`, pure):
  its texts inside the sheet and counts of blank cells. A blank cell adds `""` to CONCAT and to a
  TEXTJOIN that ignores empty texts or joins with empty delimiters only. A TEXTJOIN that keeps empty
  texts adds a delimiter per cell: its length is computed from the counts, and past the cap it answers
  `#CALC!` as before, without the texts being listed; within the cap the texts are listed and joined as
  before.

## Left out

- An expression over a range wider than a few columns (`SUM(1+B2:XFD1048576)`,
  `SUMPRODUCT((B1:XFD1048576>0)*1)`, a nested `SUM(TRANSPOSE(C2:XFD1048576))`) still builds one element
  per place; it needs a table whose blank places stand for many cells. A list of more places than an
  array can hold now fails with an error in the cell instead of running the process out of memory.
- FILTER, SORT, TAKE and an expression over a full-height column still evaluate their include or
  element expressions place by place.

## Verification

- `tests/engine/test_areaRuns.ts`: the runs, read back place by place, equal a cell-by-cell walk over
  generated ragged grids and areas reaching past them on every side; unit cases for empty, inverted and
  off-grid areas.
- `tests/engine/test_textRuns.ts`: runs join exactly as the texts listed one per cell over generated
  sparse ranges; unit cases over billions of blank cells.
- `tests/engine/test_rangeRunsGenerated.ts` (generator `rangeRunsGenerator.ts`): lookups, CONCAT /
  TEXTJOIN, criteria and table readers over ranges inside and past the data answer as the same sheets
  padded with blank cells, which take the cell-by-cell read.
- `tests/engine/test_hugeRangeRuns.ts`: the #676 formula, lookups over full-height columns, a workbook
  of many such lookups, and CONCAT / TEXTJOIN over most of the sheet finish within the time budget.
- Old-vs-new differential over generated workbooks (this generator padded and not, the grid-read and
  shared-element generators, the formula generator, the text-cap generator): every answer identical.
- Census old vs new on every target: no golden lost.
- `yarn bench` before and after, direction reported in the PR.
