# feat: SCAN and MAKEARRAY (#382)

## Goal
Add the two missing LAMBDA helpers beside MAP, BYROW, BYCOL and REDUCE.

## Design
- `functions/let-lambda.ts`, reusing the existing machinery (`lambdaArg`, `elementSource`, `callFor`, `withHoldings`, `singleCell`):
  - `SCAN([initial], array, lambda(acc, value))`: REDUCE's fold, keeping each step. A step that is a table is `#CALC!` and is carried on as that error. An initial value left out is 0, as in REDUCE.
  - `MAKEARRAY(rows, columns, lambda(row, column))`: sizes read as numbers and truncated; below 1, or a table past the sheet (`fitsInSheet`), is `#VALUE!`. Each cell is the LAMBDA at its 1-based position; a table answer is `#CALC!`.
- README: function list and the LAMBDA section.

## Left out
`ISOMITTED` needs LAMBDA parameters that may be left out (`[y]`), which the inlining in `nameBinding.ts` does not support. It is its own change.

## Tests
`tests/engine/test_scanMakearray.ts`: Microsoft's examples, the argument rules, and generated properties: SCAN's last step equals REDUCE; SCAN over a column of numbers is the running sum; MAKEARRAY equals the same table written from SEQUENCE arithmetic.
