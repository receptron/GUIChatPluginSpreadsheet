# fix: LET reads as its calculation written in place (#460)

## Problem

A LET call is evaluated as a formula of its own, and its answer is substituted:

- `=LET(x,B1,x)&"!"` (B1 empty) is `0!`: the calculation `B1`, evaluated alone, answers 0. `=B1&"!"` is `!`.
- `=SUM(LET(x,CHOOSE(2,B1:B3,TRUE),x))` and `=SUM(LET(x,TRUE,x))` are 0: SUM reads a LET as a call that may answer a table, so a TRUE it answers is skipped as a range's would be.
- `=LET(f,LAMBDA(y,y),f(B1))&"!"` is `0!` for the same reason.

#455 and #456 made IF, IFS, CHOOSE, SWITCH, IFERROR and IFNA read as their chosen argument written in place. LET was left out of both.

## Root

The two readings know choosing calls only:
- `blankChoice.ts` excludes LET from `choosingCall`;
- `chosenArgument.ts` / `chosenReading.ts` have no outcome for LET.

`unionCalls.ts` already writes a LET's calculation with its names written in (`letCalculation`), for the union reading (#424). It writes:
- a reference or union as written;
- a LAMBDA inlined where it is called;
- a number or logical value, evaluated once.

## Fix

- `unionCalls.ts`: `letWrittenInPlace(text, evaluate, writing)`, the LET call's calculation with its names written in place. It reuses `letCalculation` with in-place rules; the union reading keeps its own rules unchanged.
  - A reference is written as LET itself writes it, without brackets.
  - A choosing call bound is written as the argument it picks (`LET(x,IF(TRUE,B1),x)` → `B1`).
  - A value (a number, logical value or text, as #461 writes it) is written only when its text cannot answer a table, because a table of one cell evaluates to its one value, which reads otherwise (`SUM({TRUE})` is 0, `SUM(TRUE)` is 1).
- `blankChoice.ts`: a LET call is read through its calculation written in place, so an empty cell it answers reads as empty.
  - The cheap test for whether a call may answer an empty cell writes the calculation with a stand-in number for every value, so nothing is evaluated unless an empty cell can be reached.
  - The rule that a call holding RAND, NOW or a workbook function is never evaluated ahead (#455) applies unchanged.
- `evaluator.ts`:
  - A call among an expression's array operands, or a lifted function's, that answers such a reference is written as the reference before the element-by-element evaluation. The reference is an empty cell (choosing call or LET), or a range a LET answers (`LET(x,A1:C1,x)&"!"` spills as `A1:C1&"!"`).
  - A call that is the whole formula stays, so the cell shows 0 for an empty cell, as in Excel.
- `chosenArgument.ts` (`chosenOf`, used by the aggregates and AND/OR/XOR): a LET call is read as its calculation written in place. When that cannot be written, it is read as the one value it answers, only where `letAnswersOneValue` (#233) says the LET answers one value. Otherwise it is read as on main.
  - All of this only when the LET answers alike when evaluated again, its own LAMBDA names allowed.

## Scope

- A LAMBDA called through a LET name is covered: the name is inlined.
- A LAMBDA called where it is written was already inlined before evaluation.
- Left as on main:
  - the reference an IFERROR or IFNA bound to a name picks (it is read by its value, as IFERROR written directly reads in an aggregate), and a name bound to an error;
  - COUNTA, which reads its arguments its own way;
  - ROWS of a single value;
  - a range picked through IF inside the calculation;
  - a LET holding RAND, NOW or a workbook function.

## Tests

- `tests/engine/test_letInPlace.ts`:
  - the issue's cases;
  - a LAMBDA through a name;
  - unused and volatile bindings;
  - argument and name errors;
  - a generated property: `F(LET(x,e,x))` answers as `F(e)` for aggregates, AND, `&`, LEN and ISBLANK, over references, ranges, literals and choosing calls.
