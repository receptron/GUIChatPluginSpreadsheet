# fix: LAMBDA calls and MAP/BYROW/BYCOL/SCAN/REDUCE/MAKEARRAY pass a blank array element on (#968)

Part of #680. Follows #934 (choosers and LET pass a blank element on), #948, #903, #838.

## Problem

A blank array element (`blankElement.ts`) handed to a LAMBDA reads as 0 where the blank cell it stands
for reads as "" or as blank: `=MAP(SORT(A1:A3),LAMBDA(x,ISBLANK(x)))` ends with FALSE, and
`=LAMBDA(x,ISBLANK(x))(INDEX(SORT(A1:A3),3))` is FALSE, with A2 blank. MAP over A1:A3 itself already
answers TRUE for A2.

## Excel

No recorded case covers these shapes. Following the documented blank-cell behaviour (an element stands for
the blank cell it came from), as #903, #934 and #948 did.

## Rule

A LAMBDA passes a blank element on as LET does: each element MAP, BYROW, BYCOL, SCAN and REDUCE hand it
is the element as it is, and what the LAMBDA (or a function named in its place) answers keeps a blank
element. Readers that do not ask for blank elements still get 0 at the `evaluateFormula` boundary, so a
spilled MAP still shows 0 there.

## Change

- `let-lambda.ts`: the array a LAMBDA is mapped over is read keeping blank elements (as LET reads a value),
  and a LAMBDA's or named function's answer is evaluated keeping them.
- `bracketedCall.ts` (pure): a formula that is one call in brackets is that call. A LAMBDA called where it
  is written writes each argument in brackets (`ISBLANK((INDEX(…)))`), so the evaluator reads the call
  inside, keeping a blank element, as a bracketed reference is the reference.

## Left out

- Lookups and criteria matching a blank element: their own issue.
- COUNT reading a single blank-element value (`COUNT(IFERROR(INDEX(EXPAND({1;2},3,1,),3),1))`): its own issue.

## Verification

- census2 old (origin/main) vs new over every golden of the four targets: none lost.
- Old-vs-new differential over generated sheets, producers × LAMBDA forms × readers: every changed answer
  equals the same reader over the blank cell the element stands for.
- Permanent generated test (printed seed): a reader inside a LAMBDA over a producer answers as the same
  reader over each reference the producer's elements stand for.
- Mutation checks: revert each of the two changes and confirm the new tests fail.
