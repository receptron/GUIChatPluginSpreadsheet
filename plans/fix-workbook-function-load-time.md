# Loading a workbook function is bounded by work, not by the clock (#427)

## Cause

`buildSet` compiled each workbook function under `CALL_LIMIT_MS`, a wall-clock deadline. On a
slow or loaded machine the first compile in a fresh QuickJS module can pass that deadline. The
interrupt then reports the sound function as "does not compile: interrupted", it is left out, and
every cell calling it is `#NAME?`. Reproduced by advancing `Date.now` during loading: every
function is dropped.

## Fix

- `src/engine/stepBudget.ts`: `afterSteps(limit)`, an interrupt handler that stops after a fixed
  number of QuickJS interrupt checks. QuickJS checks after a fixed count of executed instructions,
  so the bound is the same on every machine.
- Loading uses `afterSteps(LOAD_STEP_LIMIT)` in place of the deadline. A body that only defines its
  function triggers no check; a body that closes its function early and loops, sorts a huge array or
  runs a backtracking regular expression is still stopped (QuickJS checks inside its regex engine too),
  after the same bounded work however large its input.
- An interrupted load says why: "it runs code that does not finish while loading".

## Not changed

Calls keep their wall-clock limits (`CALL_LIMIT_MS`, `CALCULATION_LIMIT_MS`): a function that runs
too long is `#NUM!` by design. On a very slow machine a call can therefore still hit that limit.

## Tests

- `tests/engine/test_stepBudget.ts`: the handler's counting, and that it never reads the clock.
- `tests/engine/test_customFunctions.ts`: loading under a clock that jumps a second per read keeps
  every sound function; a body looping while it loads is reported with the cause.

## Later

#439 turned regular expressions off inside workbook functions (`plans/fix-no-regex-in-workbook-functions.md`). The regex cases above no longer arise: a literal does not load, and a pattern built at run time fails its call.
