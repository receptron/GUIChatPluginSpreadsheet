# fix: TYPE of a LET- or LAMBDA-bound one-cell array is 64 (#905)

Part of #680, census row 7.

## Problem

`=TYPE(LET(v,{1},ABS(v)))` and `=TYPE(LET(f,LAMBDA(x,ABS(x)),f({1})))` are 64 in Excel (Mac ja-JP), 1
here. A one-cell array keeps its shape only for a read that asks for it (`evaluateTable`); LET binds a
name to its value read without the shape and answers its calculation the same way.

## Approach

- LET holds a bound value, and reads its calculation, with a one-cell array kept as a table (the
  context's `evaluateTable`): only array functions keep one, so a value, a reference's cell or a scalar
  call is held as before.
- `oneCellTables.ts`: LET and the held value (`LET.VALUE`) pass a one-cell table on where the shape is
  asked for, as array functions do. Any other read still has the one-cell table as its value.
- A LAMBDA called in place is inlined into its body, so the LET fix covers the recorded LAMBDA case.

## Verification

- Census old vs new over every golden holding LET, LAMBDA, MAP, REDUCE, SCAN, BYROW, BYCOL, MAKEARRAY or TYPE.
- Old-vs-new differential over generated LET/LAMBDA formulas binding values, one-cell and larger arrays,
  references and calls, read by TYPE and by value readers; generator and property kept as a test.
