# FILTER over full-height ranges, read row by row (#1145, part of #676)

## Problem

`FILTER(A1:B1048576,A1:A1048576>0)` reads the array cell by cell and evaluates the include expression over
every row of the sheet, for an answer holding only rows above the sheet's end.

## Rule

`filterHandler` first reads both arguments with `getRowLocalExpression` (#1126, #1137), array first as the
whole read reads it. Each is evaluated over its ranges cut past the sheet's end, its first blank row
standing for every row below. `rowLocalFilter.ts` (pure) answers from those reads when:

- include is one column, both reads have the same height and the array has fillers;
- the include filler keeps nothing (`includes(filler)` is not `true`: FALSE, 0, text or an error).

It runs `filterTable` over the leading rows of both reads (every kept row and one filler row): the rows
below would only repeat the filler row, which is not kept, and the first error (or text, #VALUE!) of
include is found at the same place. Otherwise the whole is read as before.

A lone range given to `getRowLocalExpression` (FILTER's array) is read as a table argument reads it
(`rowsOfRange` over the raw reader, a blank cell as 0), not as an expression; SUMPRODUCT never passes one.

## Proof

- Old/new differential (`calculateWorkbook` JSON compared whole) over the new
  `tests/engine/filterRowLocalGenerator.ts` (arrays one to three columns wide, includes whose blank row keeps
  nothing / everything / is an error or text, heights that differ, if_empty, readers of the spill, FILTERs
  reading their own column) and the row-local, looping, shared, kept, spill and grid generators.
- Permanent test `test_filterRowLocalGenerated.ts`: every cell, error and loop as for the sheets written out
  with blank cells (read whole).
- Full suites, census old vs new, `yarn bench` old vs new, mutation check.

## Left out

An include whose blank row is kept answers a million rows (inherent); SORT over a full column likewise;
TAKE / DROP read the whole table before their counts and would need a rule for skipping rows that hold
formulas.
