# fix #832: a blank cell read into an array stays a blank element

Part of #680 (coordinator decision 16), following #787 / #792.

## Rule (from the recordings)

Excel keeps a blank cell read into an array as an empty element, and EXPAND's pad written empty or taken
from a blank cell is the same element (formulon `h7_blank_projection`, `dynamic_array_reshape`,
`argument_shapes_batch9`, `lookup`; Mac en-US, Mac ja-JP, Windows ja-JP):

- COUNT skips it: `COUNT(SORT(A1:A3))` with A2 blank is 2; `COUNT(EXPAND({1,2;3,4},3,4,D1))` with D1 blank is 4.
- COUNTA counts it: `COUNTA(SORT(A1:A3))` is 3, `COUNTA(EXPAND({2;1},3,1,))` is 3.
- AND skips it: `AND(SORT(A1:A3))` is TRUE.
- ISBLANK of it is TRUE: `ISBLANK(INDEX(SORT(A1:A3),3,1))`, `ISBLANK(INDEX(EXPAND({2;1},3,1,),3,1))`.
- A spill shows it as 0, and the spilled cell is a 0 from then on: `COUNT(A1#)` over `EXPAND({1,2;3,4},3,4,)` is 12,
  `ISBLANK(INDEX(A1#,3,4))` is FALSE.
- SORT, TAKE and HSTACK pass it on: `COUNT(TAKE(EXPAND({2;1},3,1,),3))` is 2, `COUNT(HSTACK(EXPAND({1},2,1,),{2;3}))` is 3,
  `COUNT(SORT(EXPAND({2;1},3,1,)))` is 2, and SORT puts it last (#792's rule).
- Not every reader of a reference makes one: OFFSET, INDIRECT, INDEX(…,0), CHOOSE and IF answer a reference, and
  `COUNTA(OFFSET(A1,0,0,3,1))` is 2. Those stay references (already matching).
- WRAPROWS/WRAPCOLS with a written-empty pad pad with #N/A, not a blank (`WRAPROWS({1,2,3},2,)`): EXPAND only.

## Representation

- `src/engine/blankElement.ts` (pure): `class BlankElement` with one instance `BLANK_ELEMENT`, checked by
  `instanceof`. It is an object of its own class, so it cannot be equal to any number, text, logical value
  or error (`SpreadsheetError` is another class). `CellValue` admits it, so a function may answer it.
- `blankElementsAsZero(value)`: every blank element as 0; a value without one is returned as the same object.

## Where it is created

Only two producers:

1. SORT: the blank cells of a range it sorts (#792's `blankRowsArg` mask) become blank elements in its table
   before sorting; a blank element in a call's table (read with blanks kept) stays one. The sort keys are told
   blank by the element itself.
2. EXPAND: `pad_with` written empty (`EXPAND(x,r,c,)`, the trailing empty argument is now handed to EXPAND) or a
   lone reference to a blank cell pads with blank elements. Left out, it still pads with #N/A.

## Who sees it (the boundary)

Every value a function answers leaves the evaluator through `evaluateFormula`, which now reads blank elements
as 0 (`blankElementsAsZero`). The calculator's `evaluateValue`, `evaluateTable`, `evaluateFormula` and the cell's
own answer (spill) all go through it, so they read 0 exactly as before, and a spill writes 0 into its cells.
The only way to see a blank element is a new, opt-in read:

- `evaluateKeepingBlanks` (FunctionContext, failure as value like `evaluateValue`): the value with blank elements kept.
- `getCalledTableKeepingBlanks`: a call's table as `getRangeGrid` reads it, blank elements kept.
- `getRangeNumbersKeepingBlanks`: `getRangeValues`, except that a call's blank elements are left out rather than read as 0.

Every handler is invoked from one place (evaluator.ts), and the evaluator's own nested reads use the context's
converting reads, so no other path can carry one. The exported `evaluateFormula` keeps its old answers.

## Readers (exhaustive)

| reader                                                                                                                                                                                            | with a blank element                                                                                                 | from                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| COUNT                                                                                                                                                                                             | skips it (`getRangeNumbersKeepingBlanks`)                                                                            | recorded                                                                                                                                                               |
| AND                                                                                                                                                                                               | skips it (its table read keeps blanks)                                                                               | recorded                                                                                                                                                               |
| ISBLANK, ISNUMBER, ISTEXT, ISLOGICAL, ISNONTEXT, ISERROR, ISERR, ISNA, ISEVEN, ISODD, N, T                                                                                                        | read it as a blank cell: ISBLANK TRUE, ISNUMBER FALSE (one shared read keeps blanks; a one-cell table's element too) | ISBLANK recorded; the others follow the blank cell they already model, and keep today's answer for an EXPAND pad (FALSE for ISNUMBER, which reading 0 would turn TRUE) |
| INDEX                                                                                                                                                                                             | answers it as it is, from a call's table                                                                             | recorded (through ISBLANK)                                                                                                                                             |
| SORT                                                                                                                                                                                              | keeps it, sorts it last                                                                                              | recorded                                                                                                                                                               |
| TAKE                                                                                                                                                                                              | keeps it                                                                                                             | recorded                                                                                                                                                               |
| HSTACK                                                                                                                                                                                            | keeps it                                                                                                             | recorded                                                                                                                                                               |
| COUNTA                                                                                                                                                                                            | 0, counted (default read, same count)                                                                                | recorded, no change needed                                                                                                                                             |
| OR, XOR, TYPE, DROP, VSTACK, SORTBY, CHOOSEROWS, CHOOSECOLS, TRANSPOSE, FILTER, UNIQUE, TOCOL, TOROW, WRAPROWS, WRAPCOLS, EXPAND's own table, LET, lifting, `&`, arithmetic, every other function | 0, as today (default read)                                                                                           | unrecorded                                                                                                                                                             |

The type admits the element, so a few type-narrowing sites (display formatting, `coerceToBoolean`,
`toScalarNumber`, `valueText`, `isApproximateMatch`, database criteria, the query table, custom-function JSON)
read it as 0 explicitly; none of them can receive one through the boundary.

## Left out (costed)

- `COUNTA(CHOOSE(SEQUENCE(1),A1:A3))` (Excel 3, engine 2): the engine decides a CHOOSE whose selector is one
  value as a reference (`chosenOf`). Excel reads an array selector as an array of values. Changing that is a
  choice-reading rule over every reader of `chosenOf`; with the lift reading 0, COUNT of it would then go from
  the right 2 to 3. Needs the lift to keep blank elements first.
- XLOOKUP over an array of lookups landing on blanks (`COUNT(XLOOKUP(SEQUENCE(3),D1:D3,E1:E3))` 2,
  `ISBLANK(INDEX(…,2,1))` TRUE): each lifted lookup answers a reference to a blank cell; the lift reads each
  element through the converting read. Needs a blank-keeping lift (arrayEvaluation.ts), shared with the
  lookup-error-order work.
- `COUNTA(XLOOKUP(2,…))` over a blank (0) is reference semantics, not an array element.
- `&` reading a blank element as "" and OR skipping it are Excel's rule but unrecorded here; they read 0.
- A reader that is not opted in reads EXPAND's empty pad as 0 where it read #N/A before (`SUM(EXPAND({2;1},3,1,))`
  is now 3, was #N/A, as Excel answers). Through LET (`LET(x,EXPAND(…,),COUNT(x))`) COUNT now counts the pad as 0
  where it skipped the #N/A by accident; a LET binding would have to keep blank elements to fix it.
- The boundary scans every table a formula answers for a blank element (one pass, no copy when there is none).

## Verification

- Unit tests of blankElement.ts in both directions (no element, nested, every value kind, empty table).
- Recorded cases newly matching kept as a fixture test.
- Census old (origin/main) vs new over every golden of the four targets: no case that matched fails.
- Old-vs-new differential over generated sparse sheets through every array function and aggregate (blank cells,
  formula empty text, numbers, text, logicals, errors), each changed answer explained by the rule; the generator
  and property kept as a permanent test.
- Demo: a SORT over a column with a blank and an EXPAND with an empty pad spill 0 in the browser.
