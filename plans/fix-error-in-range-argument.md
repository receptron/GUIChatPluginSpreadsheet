# fix: an error written where a function reads a range is the call's answer (#521)

## Problem

An error value written in an argument a function reads as a range is not passed on:
`=COUNTIF(#VALUE!,1)` is 0, `=VLOOKUP(1,#VALUE!,1,0)` and `=INDEX(#VALUE!,1)` are `#ERROR!`,
`=MATCH(1,#VALUE!,0)` is `#N/A`, `=ROWS(#REF!)` is `#VALUE!`.

The engine writes such errors itself: #506 writes `#REF!` for a range whose ends name different
sheets, and #520 writes `#VALUE!` for a reference across sheets outside the functions that take one.
Inside COUNTIF, VLOOKUP and the like those turned into 0 or the wrong error.

## Rule

An argument at a range place that is only an error value (`#VALUE!`, `(#REF!)`) makes the call
answer that error, unless an argument before it that is read as one value is already an error.
Then the function decides as it did, so the error order among arguments does not change.

A range that holds error cells is not an error argument and keeps each function's own reading
(`COUNTIF(C1:C3,1)` with an error in C1 still counts).

## Where

- `src/engine/rangeArguments.ts` (new, pure): the range places per function and
  `errorAtRangeArgument(name, args, isError)`. `isError` is injected.
- `src/engine/evaluator.ts`: one check before the handler runs, throwing the error.

Range places: COUNTIF, SUMIF, AVERAGEIF, COUNTIFS, SUMIFS, AVERAGEIFS, MAXIFS, MINIFS (ranges and
sum/average/max/min range); VLOOKUP, HLOOKUP, MATCH, XMATCH (table/array); XLOOKUP and LOOKUP
(lookup and result arrays); INDEX and OFFSET (reference); ROWS, COLUMNS, ROW, COLUMN, COUNTBLANK.

## Left out

- A call that answers an error at a range place (`COUNTIF(NA(),1)`); Excel does not take a
  non-reference there.
- An error a choosing call answers at a range place (`COUNTIF(IF(TRUE,#N/A),1)`).

## Verification

- `tests/engine/test_errorInRangeArgument.ts`: each family, the error-order guard, error cells in a
  range unchanged, and a generated property: for any listed function and range place, a lone
  error there is the answer unless an earlier one-value argument is an error.
- Differential main against branch over generated calls; only calls with an error written at a
  range place change.
- Nothing is checked in real Excel: the rule is inferred from Excel's general error propagation.
