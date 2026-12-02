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

- `unionCalls.ts`: export `letWrittenInPlace(text, evaluate)`, the LET call's calculation with its names written in, or null.
- `blankChoice.ts`: a LET call is read through its calculation written in place.
  - The cheap test for whether a call may answer an empty cell writes the calculation with a stand-in number for every value, so no evaluation happens unless an empty cell can be reached.
  - The rule that a call holding RAND, NOW or a workbook function is never evaluated ahead (#455) applies unchanged.
- `chosenArgument.ts` (`chosenOf`, used by the aggregates and AND/OR/XOR): a LET call is read as its calculation written in place. When that cannot be written (a text, error or table value is bound), it is read as the one value the call answers; a table answer is still read as a range.
  - Both only when the LET evaluates alike when evaluated again, the rule #455 uses. Otherwise it is read as on main.

## Scope

- A LAMBDA called through a LET name is covered: the name is inlined.
- A LAMBDA called where it is written is already inlined before evaluation (`=LAMBDA(y,y)(B1)&"!"` is `!` on main).
- Left out: a name bound to a calculation that answers a reference, such as `INDEX` or `IF`. LET holds its value, so `=LET(x,IF(TRUE,B1),x)&"!"` is unchanged. Also left out: a LET holding RAND, NOW or a workbook function.

## Tests

- `tests/engine/test_letInPlace.ts`:
  - the issue's cases;
  - a LAMBDA through a name;
  - unused and volatile bindings;
  - argument and name errors;
  - a generated property: `F(LET(x,e,x))` answers as `F(e)` for aggregates, AND, `&`, LEN and ISBLANK, over references, ranges, literals and choosing calls.
