# fix: an aggregate reads the one value IF, CHOOSE or SWITCH chooses as written (#453)

## Problem

`=SUM(CHOOSE(2,B1:B3,TRUE))` is 0, where Excel answers 1. An aggregate (SUM, COUNT, AVERAGE and the
like) decides from the argument's text whether it is a table: a choosing call with a range in any
argument "may answer a table", so the call's answer is read as a table's cells, and a table's TRUE or
text is skipped. When a single value decides, the call answers its chosen argument, and Excel reads
that argument as if it were written there.

## Fix

- `choiceOutcome.ts` (pure) decides, for IF, IFS, CHOOSE, SWITCH, IFERROR and IFNA, the argument the
  call answers with, or the one value it answers instead (an error, #N/A, FALSE for a left-out
  branch, IFERROR's or IFNA's value), each deciding argument evaluated once.
  - The functions' handlers answer from it (`functions/choosingHandler.ts`).
  - The aggregate reading uses the same outcome, so the two cannot disagree, and the call is
    never evaluated a second time (a volatile index draws once).
- `chosenReading.ts` reads a choosing call that one value decides as its chosen argument written in
  its place (a reference as a reference, a value as a value), or as its one value. A call an array
  decides is read as before: a table, element by element.
- `collectArgumentValues` (statistical.ts, every aggregate reading its arguments through it) and
  AND / OR / XOR's `argValues` use it.

## Scope

- Left out: COUNTA (its own reader; its reading of `""` written directly needs checking against
  Excel first), LET, and readers taking a table argument (CONCAT, TEXTJOIN, SUMPRODUCT, lookups).
- `unionCalls.ts` keeps its own choosers for unions; it could read `choiceOutcome.ts` too.

## Tests

- `tests/engine/test_chosenValueInAggregates.ts`: the issue's formulas, each choosing function, and
  a generated property: an aggregate over a choosing call decided by one value equals the aggregate
  with the chosen argument written in its place.
