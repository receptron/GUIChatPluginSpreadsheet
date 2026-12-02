# fix: IFS over an array condition in any pair (#444)

## Problem

`=IFS(FALSE,1,A1:A3>0,2)` is `#VALUE!`. A choosing function (IF, IFS, IFERROR, IFNA) is evaluated
element by element only when its first argument holds an array (`registry.ts`, `DECIDING_ARGUMENT`).
Every IFS condition takes one value, so an array in any of them should lift the call, as an array in
the first one already does.

## Plan

- `registry.ts`: replace the single deciding position with a per-function list. IF, IFERROR and IFNA
  keep `[0]`; IFS's conditions stand every second argument from 0.
- An error element of a lifted IFS reaches IFS as an error written in its place (as for IF), so an
  error in a value no pair chooses is not the answer.
- Tests in `tests/engine/test_elementwiseCalls.ts`: the issue's case, an array in a later pair after a
  pair that holds, several array conditions, errors, and a generated check that each element of the
  lifted call equals the call on that element's cells.

## Scope

- CHOOSE with an array index and SWITCH with an array expression or case value are also `#VALUE!`.
  They are not choosing functions in the registry today, and making them one changes how their other
  arguments are evaluated, so they are a separate issue.
