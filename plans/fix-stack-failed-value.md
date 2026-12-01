# fix: HSTACK, VSTACK and EXPAND keep a failed calculation as a cell (#384)

## Problem

`tableArg` reads a single value with `evaluateFormula`. `NA()` answers an error value, so `HSTACK({1;2},NA())` keeps it as a cell, but `1/0` throws, and `HSTACK({1;2},1/0)` was one `#DIV/0!` for the whole table. Excel places the error and fills the shorter table with #N/A.

## Fix

- `table-args.ts`: `placedTableArg`, a table argument whose single value is read with the error caught (the reading `padArg` already used, now shared as `valueOrError`).
- HSTACK, VSTACK and EXPAND read their tables with it.
- Every other function keeps `tableArg`: FILTER, SORTBY and GROUPBY answer the thrown error itself, which a 1×1 error table would turn into `#VALUE!` (measured).

## Tests

`tests/engine/test_stackFailedValue.ts`. Differential over the table functions, each argument replaced by failing calculations: only HSTACK, VSTACK and EXPAND change, each to what the same error written as a value gives.
