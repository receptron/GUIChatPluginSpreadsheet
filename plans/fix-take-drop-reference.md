# fix: TAKE and DROP of a reference answer a reference (#898)

Part of #680, census row 7.

## Problem

`=ISREF(TAKE(A1:B2,1,1))` is TRUE in Excel (Mac ja-JP recording), FALSE here. TAKE and DROP of a
reference answer the reference of the rectangle they keep; the engine only ever answers their values.

## Approach

- A pure rule in `src/engine/functions/sliceSpans.ts`: the rows and columns TAKE or DROP keeps of a
  table of a given size (moved out of array-functions-math.ts, which keeps using it), and the bounds of
  the kept rectangle of a reference (null when nothing is kept).
- TAKE and DROP get the registry's `chosenArgument` hook, as XLOOKUP has: when the array argument names
  one reference (written, or reached through a choosing call, LET or another reference call) and each
  count is one value that is no error, the call answers the reference of the rectangle it keeps.
  Otherwise (an array, an array of counts, an error, nothing kept) null, and the call is evaluated as now.
- Every place that already follows XLOOKUP to its reference then follows TAKE and DROP too: ISREF,
  ROW/COLUMN, CELL, AREAS, SHEET, LET bindings, and the aggregates that read an argument's values.
- COUNTA and COUNTBLANK read an argument as the argument it is written in place as (`writtenInPlace`
  in chosenArgument.ts), so a TAKE or DROP of a reference is counted as that reference, a blank cell
  skipped by COUNTA and counted by COUNTBLANK.
- TAKE and DROP read a written reference's blank cells as blank elements, as SORT does, so a reader of
  their values (ISBLANK, SORT, a spill) sees a blank cell as blank; a one-cell reference is read as the
  range of that cell.

## Not changed

- The value of a TAKE or DROP call at the top of a cell.
- TAKE/DROP as an end of the range operator (`A1:TAKE(…)`): no recording covers it.

## Verification

- Census old vs new over every golden holding TAKE or DROP.
- Old-vs-new differential over generated TAKE/DROP calls inside reference-reading and counting
  functions; each changed answer explained by the rule. Generator and property kept as a test.
