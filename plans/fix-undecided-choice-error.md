# fix: a choosing call whose deciding argument is an error answers that error as a value (#535)

## Problem

Since #493 and #511, a function reads a choosing call (IF, IFS, CHOOSE, SWITCH, LET) that may name a
cell as the cell it chooses. Finding that cell decides the call ahead of the function. When the
deciding argument is an error (`IF(A1>0,B1,C1)` with A1 `#N/A`), deciding throws, and the error
becomes the outer call's answer before the outer function runs:

- `=ISERROR(IF(A1>0,B1,C1))` is `#N/A` (TRUE in 5.3.0), likewise ISNA, ERROR.TYPE, TYPE, ISREF.
- `=LET(x,IF(A1>0,B1,C1),ISERROR(x))` is `#N/A`.
- `explain` shows every part of such a formula as `""`: the call recording the parts never runs.

With value branches (`IF(A1>0,1,2)`) nothing is decided ahead, and ISERROR is TRUE.

## Rule

A choosing call whose deciding argument fails names no argument. It is left to the function around
it, which reads it as the error value it evaluates to, as it reads `IF(A1>0,1,2)`.

## Where

`chosenText` in `src/engine/functions/chosenArgument.ts`, the one step every reference resolver
(`referenceNamedBy`, so ROW and ISREF through #493, and `alikeReferenceOf`, so #497 and #511) takes
through a choosing call: a formula error while deciding answers null. Errors an OFFSET, INDIRECT or
INDEX call names (`#REF!` off the sheet) are not caught: they come from `calledReference`, not here.

## Checks

- `tests/engine/test_undecidedChoice.ts`: the cases above, and a generated property: for an outer
  function that reads errors and a choosing call decided by an error, the answer with reference
  branches equals the answer with value branches.
- Main against the branch over generated formulas: only formulas holding a choosing call decided by
  an error, with a branch naming a reference, change.
