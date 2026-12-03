# fix: a reference IF, CHOOSE, IFS, SWITCH or LET answers is read as that reference (#500)

## Problem

A function given a choosing call that answers a reference read the call's value, not the reference:
`=COUNTA(IF(TRUE,A2:B3))` counted the range's empty cell, `=COUNTBLANK(IF(TRUE,A1:A3))` missed it,
`=COUNTIF(IF(TRUE,A1),">0")` was 0, `=MATCH(3,IF(TRUE,A1),0)` `#N/A`, `=INDEX(IF(TRUE,A1),1)` `#ERROR!`.
A function taking one value, given such a range, answered `0` for its empty cells
(`=UPPER(IF(TRUE,A1:A3))`), and an operator beside the call did the same (`=IF(TRUE,A1:A3)&"!"`).
#493 made these calls answer the reference for ROW, ISREF and the range operator, and #497 for LET.

## Approach

The evaluator already writes a reference in place of a call where the call answers one that reads
otherwise than its value (`referenceAnsweredBy`: an empty cell a choosing call answers, a range a LET
answers), both for a function's arguments and for the operands beside an operator. Add one more case:
a choosing call or LET that answers a written cell or range, found through `alikeReferenceOf`, the
resolver #493 and #497 use (it declines calls that answer anew). A call is decided ahead only when one
of its arguments, as written, is a reference or a call that may answer one.

The rule the change states: each formula answers as the same formula with the reference written in
place of the call. A call that is the whole formula stays as it was.

## Left out

- A call decided by an array (one decision per element): not one reference.
- A union answered (`IF(TRUE,(A1,B1))`): already read area by area where it is read.
- A call holding RAND, NOW or a workbook function: not decided ahead, as in #497.
- IFERROR and IFNA, unless their answer is an empty cell (as before): unconfirmed in Excel documentation.

## Verification

- `tests/engine/test_rangeThroughChoice.ts`: the issue's formulas, what stays, and a generated check
  over the registered functions that a call with one reference argument wrapped in a choosing call or
  LET answers as the call with the reference written.
- Main against branch over generated formulas (every registered function, and operators beside the
  call): every changed answer equals the written-reference form.
