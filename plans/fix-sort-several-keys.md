# fix: SORT by several keys (#376)

## Problem

`SORT(A1:B4,{1,2},{1,-1})` was `#VALUE!`: sort_index and sort_order were each read as one number. Microsoft's SORT page lets each be an array, one entry a key.

## Fix

- `optionalNumbersArg` (functions/table-args.ts): one value as before, or each cell of a range or array in order.
- `sortTable` (functions/array-functions-math.ts) takes lists of indexes and orders. One order serves every key; otherwise the counts must match. It sorts with the stable key sort SORTBY already uses. An index outside the table, a bad order or orders that do not pair up are `#VALUE!`.
- One index and one order read exactly as before.

## Tests

`tests/engine/test_sortSeveralKeys.ts`: the pure rule both ways, the formula path (array constants as rows or columns), and a generated check that SORT over a list of keys agrees with SORTBY over the same columns (seed printed).
