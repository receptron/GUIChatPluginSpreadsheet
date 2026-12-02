# fix: the union reading of CHOOSE takes the index CHOOSE takes (#458)

## Problem

`unionCalls.ts` reads the union a choosing call answers (`SUM(CHOOSE(2,A1,(A1,B1)))`). #459 routed it
through `choiceOutcome.ts` but kept two rules of its own, named, so that refactor changed no answer:

- `numberIndex`: CHOOSE's index is taken only as a number. `=SUM(CHOOSE("2",A1,(A1,B1)))` and
  `=SUM(CHOOSE(TRUE,(A1,B1)))` are `#VALUE!`, though `=CHOOSE("2",A1,B1)` is B1.
- A deciding value that evaluates to nothing (null) is read as no choice, where the function reads it
  (IF as FALSE).

## Fix

- `unionCalls.ts`: drop `numberIndex` and the null rule. The reading then decides exactly as
  `chooseOutcome` / `ifOutcome` / `ifsOutcome` / `switchOutcome` do. A table still decides nothing
  here: the function answers it element by element.
- `tests/engine/test_oneChoiceDecider.ts`: the pinned "as it always has" cases keep only the table;
  the generated property draws text indices, logical indices and empty values too, and holds with no
  exception.

## Scope

- Only the union reading. `blankChoice.ts` keeps its IFERROR/IFNA rule (an empty or non-finite first
  value is nothing to catch); it is not part of #458.
- Through the engine, an empty cell reaches the reading as 0, not null, so the null half is shown by
  the unit property only.

## Verification

- A probe through the engine: `=SUM(CHOOSE("2",A1,(A1,B1)))` and `=SUM(CHOOSE(TRUE,(A1,B1)))`.
- The generated property in `test_oneChoiceDecider.ts`.
- format, lint, typecheck, build, test, test:engine, test:fixtures.
