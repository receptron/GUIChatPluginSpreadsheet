# fix: an empty cell INDEX picks reads as empty (#507)

## Problem

INDEX's reference form answers a reference. An empty cell it picks read as the value 0 wherever the
call is an operand or an argument: `=INDEX(A1:A3,3)&"!"` was `0!`, `ISBLANK(INDEX(A1:A3,3))` FALSE,
`COUNTA(INDEX(A1:A3,3))` counted it, `ISNUMBER` said TRUE. The same cell chosen by IF or picked by a
top-level OFFSET already read as empty (#455). An OFFSET or INDIRECT inside a choosing call
(`IF(TRUE,OFFSET(A3,0,0))&"!"`) had the same fault.

## Approach

`blankChoice.ts` already finds the empty cell a choosing call or LET answers, and the evaluator writes
that cell's reference in place of the call where it is an operand or an argument. Extend the same rule:
a whole INDEX, OFFSET or INDIRECT call is followed to the one cell it picks through the injected
`referenceOf` (the resolver #493 and #497 use, which declines calls that answer anew), and an empty
cell found there reads as empty. Choosing calls reach it too, since the chosen argument is read by the
same function.

A call that is the whole formula still shows 0, as a cell showing an empty reference does.

## Left out

- An INDEX that picks more than one cell (`INDEX(A1:B3,3,0)&"!"`): a range, not a single cell.
- A call holding RAND, NOW or a workbook function: not decided ahead, as in #497.
- A range a choosing call answers read by COUNTA, COUNTIF and the like: #500.

## Verification

- Tests in `tests/engine/test_indexEmptyCell.ts`, with a generated check that each formula with an
  INDEX/OFFSET/INDIRECT call answers as the same formula with the picked reference written.
- Main against branch over generated formulas; every changed answer equals the written-reference form.
