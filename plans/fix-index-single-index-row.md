# fix: INDEX with one index on a 2-D table answers the whole row (#819)

Part of #680.

## Problem

`INDEX(table, n)` with the column left out reads `n` as the row and picks column 1 whenever the table is not a single row. On a table of several rows and several columns Excel answers the whole n-th row (and with `0` the whole table).

## Rule

With the column left out:

- one row, several columns: the index is the column (unchanged);
- one column (or one cell): the index is the row (unchanged);
- several rows and several columns: the index is the row, and every column is picked (column `0`).

A given column (even one that is `0`) is read as written.

## Design

- A pure rule `indexPositions(shape, first, second)` in its own file, `src/engine/indexPositions.ts`, returning the row and column positions.
- INDEX's handler (`functions/lookup.ts`) and INDEX's reference reading (`referenceCalls.ts`, used by ROW/COLUMNS/ISREF/SUM over the reference) both route through it, so the value and the reference agree.
- Out of range keeps its errors: a negative position is #VALUE!, past the table's end #REF!.

## Verification

- Unit tests for the rule over generated shapes and positions, both directions.
- Old-vs-new differential over generated INDEX calls (ranges, array constants, computed arrays; one index and two; `0`, fractional, negative, out of range; INDEX read as a reference), every changed answer explained by the rule.
- Census over every golden with an INDEX case, old vs new.

## Out of scope

A multi-cell INDEX at the end of a range (`A1:INDEX(A1:C3,0,2)`): already unsupported for `0` picks; the engine has no chained range operator to fall back on.
