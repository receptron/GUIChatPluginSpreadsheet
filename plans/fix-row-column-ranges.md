# fix: ROW and COLUMN of a range answer each row or column (#378)

## Problem

`ROW(A2:A3)` was 2, `SUMPRODUCT(ROW(A1:A3))` 1, `SMALL(IF(A1:A3>1,ROW(A1:A3)),1)` 1: ROW and COLUMN answered a range's first cell, a limit stated in the code and the README. Excel answers every row or column the reference spans.

## Fix

- `positionsOf` (functions/reference-math.ts, pure): one number for one row or column; a column of row numbers or a row of column numbers for several.
- ROW and COLUMN register `spills` and a new `answersTableFor` (registry.ts): a call answers a table only when its reference spans several rows (ROW) or columns (COLUMN) — `spansSeveral`. `CALL_NAMES.answersTable` asks it before `spills`. So `ROW()`, `ROW(C10)` and `ROW(A1:C1)` inside an expression are read as one value exactly as before; marking ROW as always spilling sent every expression over it down the array path, where an error inside a lookup value turned into `#N/A`.
- README: the ROW / COLUMN sentence.
- `test_rowColumn.ts` pinned the first-cell answer for `ROW(B4:D9)`; it now pins the spill.

## Tests

`tests/engine/test_rowColumnRanges.ts`: the pure rules, the classic idioms, single-row calls unchanged, and a generated check that ROW / COLUMN of a range equal SEQUENCE over it (seed printed).
