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
  ROW/COLUMN, CELL, AREAS, SHEET, LET bindings, and the counting functions, which then skip a blank
  cell in it as they skip one in a range.

## Not changed

- The value of a TAKE or DROP call at the top of a cell.
- TAKE/DROP as an end of the range operator (`A1:TAKE(…)`): no recording covers it.

## Verification

- Census old vs new over every golden holding TAKE or DROP.
- Old-vs-new differential over generated TAKE/DROP calls inside reference-reading and counting
  functions; each changed answer explained by the rule. Generator and property kept as a test.
