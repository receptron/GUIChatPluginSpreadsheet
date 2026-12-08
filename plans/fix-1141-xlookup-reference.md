# XLOOKUP answers a reference whatever its lookup array is (#1141, part of #680)

## Problem

`xlookupChosenArgument` (functions/xlookup.ts), through which ISREF, ROW, CELL, COUNTA, WORKDAY's
holidays and the other readers of a reference see what XLOOKUP answers (#890), gave the reference only
when both the lookup array and the return array were written as references. `=ISREF(XLOOKUP(1,{1},B1:B1))`
was FALSE, so WORKDAY read a TRUE found that way as a value instead of refusing it as it refuses a
referenced TRUE, and `=COUNTA(XLOOKUP(1,{1},B3:B3))` counted a blank B3.

## Rule

Excel's XLOOKUP answers a reference whenever its return array is a reference. The lookup array only says
which way the lookup runs (along a row, or down a column) and where the match is. The return array is a
reference written there or one a call answers there (`IF(TRUE,B1:B3)`, `TAKE(B1:B4,3)`), read as TAKE and
DROP read theirs (#898).

## Change

- `xlookupChosenArgument`: the return array through `referenceNamedBy`; the lookup array's direction from
  its shape (`lookupTable`, as `returnedAt` already reads it) rather than from written bounds.

## Out of scope

- OFFSET of such an XLOOKUP: OFFSET's reading of a call (#1140).

## Verification

- Tests both ways: ISREF, ROW, CELL, COUNTA, WORKDAY over XLOOKUP with an array constant, a calculation and
  a range as lookup array; FALSE for a return array that is no reference, a lookup value array, a failed lookup.
- Generated formulas: old vs new over XLOOKUP calls read by reference readers; every change explained by the
  rule. Kept as a test: XLOOKUP read by a reader answers what the reference worked out on its own answers.
- Census of recorded cases before and after.
