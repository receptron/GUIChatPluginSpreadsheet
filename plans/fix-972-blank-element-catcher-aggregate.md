# fix: aggregates read IFERROR/IFNA of a blank array element as that element (#972)

Part of #680. Follows #934 (choosers pass a blank element on), which left this reader change out.

## Problem

`=COUNT(IFERROR(INDEX(EXPAND({1;2},3,1,),3),1))` is 1: an aggregate reads IFERROR's answer as one value
given directly, and the blank element (`blankElement.ts`) that answer is reads as 0 there. The same
aggregate over IFERROR of a blank cell (`COUNT(IFERROR(H1,1))`) reads the cell and answers 0, and over
IF choosing the element (`COUNT(IF(TRUE,INDEX(EXPAND({1;2},3,1,),3)))`) it reads the element as written
and answers 0.

## Excel

No recorded case covers the shape. Following the documented blank-cell behaviour (an element stands for
the blank cell it came from), as #903, #934 and #948 did.

## Rule

IFERROR or IFNA whose value argument answers a blank element chooses that argument, as IF chooses one: a
blank is no error and no #N/A. An aggregate then reads the argument as if written in the call's place.
Any other value they answer (a logical, text, a number) is still read as a value given directly.

## Change

- `chosenReading.ts` (pure): a deciding argument read by place also says whether it is a blank element;
  IFERROR and IFNA whose first argument is one answer with that argument.
- `chosenArgument.ts`: the deciding arguments are evaluated keeping blank elements; every outcome still
  reads a blank element as 0, as before.

## Left out

- Lookups and criteria matching a blank element: their own issue.

## Verification

- census2 old (origin/main) vs new over every golden of the four targets: none lost.
- Old-vs-new differential over generated sheets, producers × catchers × aggregates: every changed answer
  equals the aggregate over the producer's element as written, which reads as the blank cell.
- Permanent generated test (printed seed) of that property; mutation checks on each part.
