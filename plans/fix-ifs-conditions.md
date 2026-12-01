# IFS reads its conditions as IF does

## Problem

IFS had its own condition reading: references substituted as text, then a hand-written comparison parser. An error condition read as true (`=IFS(NA(),1)` was 1), text read as true, and a condition that was a call such as `AND(…)` was `#NAME?`.

## Design

`ifsFrom` in `functions/logical.ts` reads the pair at a position: the condition is evaluated and read with `logicalOf`, exactly as IF reads its condition. An error is the answer; FALSE moves to the next pair; TRUE answers the value as before (a lone literal as its text, otherwise `answerArgument`). No pair holding is `#N/A`. The unused imports of the old path go; the parser stays in `condition.ts`, which other code and its own tests use.

## Tests

- `tests/engine/test_ifsConditions.ts`:
  - the readings above;
  - a generated check that `IFS(c1,v1,c2,v2,…)` answers as `IF(c1,v1,IF(c2,v2,…NA()))`.
- `test_ifsInjection.ts`: the cases that pinned a text condition as true now expect `#VALUE!`. What those tests guard, that a cell's text is never run or read as a comparison, still holds.
