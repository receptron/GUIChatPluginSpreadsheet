# Fix: an error a calculation gives in a range argument (#523)

## Problem

#522 made an error **written** where a function reads a range the call's answer (`=COUNTIF(#N/A,1)` is
`#N/A`). The same error arriving from a calculation is not: `=COUNTIF(NA(),1)` is 0,
`=VLOOKUP(1,NA(),1,0)` is `#ERROR!`, `=ROWS(1/0)` is `#VALUE!`, and the same through `IF(TRUE,#N/A)`,
`CHOOSE(1,#N/A)` and `LET(x,#N/A,x)`.

## Rule

At a range place (`rangeArguments.ts`), an argument that names no reference and whose value is an error is
the call's answer, as the error written there is. An argument that names a reference (`A2`,
`INDEX(A1:A3,2)`, `IF(TRUE,A2)`, a union) keeps each function's reading of that reference, so a cell holding
an error inside the range is read as before (`COUNTIF(A2,1)` with A2 `#N/A` stays 0). A reference call that
answers an error (`INDEX(A1:A3,9)` is `#REF!`) answers that error.

## Design

- `rangeArguments.ts` gains `computedRangeError(arg, reading)`, pure, with the reading injected:
  `referenceOf` (the reference, union or error code the argument names), `decidedAhead` (whether the
  argument may be evaluated ahead of the call: no draw or workbook function in a call that may name a
  reference) and `evaluate`. `errorAtRangeArgument` takes the place's error from an injected reader whose
  default stays the written error, so existing callers keep their reading.
- `evaluator.ts` injects `boundReferenceOf` (what LET and #493 already use), `evaluatesAlike` and
  `outcomeOf`.
- `referenceCalls.ts` (OFFSET resolved in text, only when no choosing call or LET is in the formula)
  injects `indexCallReference` and its own `valueOf`; a choosing call in OFFSET's first argument reaches the
  evaluator path instead.

## Left out

- A range on a sheet that does not exist (#527): `INDIRECT("Nope!A1")` names a reference, so it is not an
  error here.
- A computed value that is not an error (`COUNTIF(5,1)`) answers as on main.

## Verification

- Pure tests of `computedRangeError` both ways (reference named, error named, value evaluated, not decided
  ahead).
- The issue's table, and a generated property: for each listed function and range place, an error produced
  by `NA()`, `1/0`, `IF`, `CHOOSE`, `LET`, `IFERROR` or a LAMBDA call answers as the same error written;
  a reference to a cell holding that error answers as on main.
- Differential main vs branch over generated calls: every changed answer equals the written-error answer.
