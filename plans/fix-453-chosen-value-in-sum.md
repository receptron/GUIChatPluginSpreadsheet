# fix: an aggregate reads the one value IF, CHOOSE or SWITCH chooses as written (#453)

## Problem

`=SUM(CHOOSE(2,B1:B3,TRUE))` is 0, where Excel answers 1. An aggregate (SUM, COUNT, AVERAGE and the
like) decides from the argument's text whether it is a table: a choosing call with a range in any
argument "may answer a table", so the call's answer is read as a table's cells, and a table's TRUE or
text is skipped. When a single value decides, the call answers its chosen argument, and Excel reads
that argument as if it were written there.

## Fix

- `collectArgumentValues` (statistical.ts), the one place the aggregates read their arguments, asks
  first whether an argument is a choosing call (IF, IFS, CHOOSE, SWITCH, IFERROR, IFNA) whose
  deciding arguments hold no array.
  - The chosen argument is then read in its place, as written: a range as a range, a value as a value.
  - IFERROR and IFNA answer their first argument's value when it is not the error they catch; that
    value is read as a value written directly.
  - A branch left out, an empty one, or a failed condition: the call's own answer, one value.
- The choosers are the ones `unionCalls.ts` already uses to find a union a call answers.
- A call whose deciding argument is an array is read as before: a table, element by element.

## Scope

- Every function reading its arguments through `collectArgumentValues`.
- Left out: LET (its own rule, `letAnswersOneValue`), and readers that do not go through
  `collectArgumentValues`; listed in the PR.

## Tests

- `tests/engine/test_chosenValueInAggregates.ts`: the issue's formulas, each choosing function, and
  a generated property: an aggregate over a choosing call decided by one value equals the aggregate
  with the chosen argument written in its place.
