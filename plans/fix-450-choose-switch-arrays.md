# fix: CHOOSE and SWITCH over an array index, expression or case value (#450)

## Problem

With A1:A3 holding 1, 0, 2, `=CHOOSE(A1:A3+1,"a","b","c")`, `=SWITCH(A1:A3,1,"one","x")` and
`=SWITCH(1,A1:A3,"m","x")` are `#VALUE!`. Excel answers element by element, as for IF. The left-lookup
idiom `=CHOOSE({1,2},B1:B3,A1:A3)` is `#VALUE!` too, and so is a chosen range (`=CHOOSE(2,1,B1:B3)`),
which Excel spills.

Cause: CHOOSE and SWITCH are not choosing functions in `registry.ts` (`DECIDING_ARGUMENTS`), so an
array in their deciding argument is not lifted, and a table they choose is cut to one value.

## Plan

- `registry.ts`: CHOOSE decides by its index (argument 0); SWITCH by its expression and its case
  values. SWITCH's case values depend on its argument count (an odd argument left at the end is the
  default, which does not decide), so a function's deciding places become a function of the call's
  argument count, with SWITCH's taken from `switchCases` in `choose-math.ts`.
- What this keeps: with one value in each deciding argument, the handler runs as before, evaluating
  only the chosen argument, now answering it whole. The union reading of #424 runs before any of this.
- Tests in `tests/engine/test_elementwiseCalls.ts`: the issue's cases, the left-lookup idiom, a chosen
  range spilling, the default not deciding, an unchosen error not reaching the answer, and a generated
  check that each element of the lifted call equals the call on that element's cells.
