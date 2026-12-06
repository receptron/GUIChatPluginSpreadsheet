# Fix: a failed calculation in a function argument is handed to the function as its error value (#734)

Part of #680.

## Rule

Excel reads a function's arguments left to right. An argument that fails is an error value the
function meets in its turn, whether the error comes from a cell, from `NA()`, or from a calculation
written in the argument (`1/0`). The engine handed the first two to the handler as values but let a
written calculation's failure throw out of `evaluateFormula`, so the handler ended before it read the
earlier argument (`=SUM("abc",1/0)` answered `#DIV/0!`; Excel `#VALUE!`).

## Change

- `src/engine/argumentFailure.ts` (pure): wraps a reader so a `FormulaError` it throws comes back as
  that error's value; anything else is rethrown.
- `src/engine/evaluator.ts`: the `evaluateFormula` / `evaluateValue` handed to every handler go
  through it. Operator order (`errorOrder.ts`) is untouched.
- Kept failing the whole call, as before:
  - a table argument read whole (`tableArg`: FILTER, SORTBY, TAKE, …) answers the failure itself
    (#384 decided this), through a throwing `evaluateOrFail` on the handler context;
  - an argument that is a reference on a sheet the workbook does not have stays the formula's #REF!
    (#527), even for a reader that skips errors (COUNT, COUNTA).
- Handlers that relied on the throw:
  - DAYS: both arguments' errors before either is converted (Excel's recorded `DAYS(A1,B1)`, `DAYS(C1,D1)`).
  - DELTA: second argument first (recorded `DELTA(A1,B1)`, `DELTA(B1,A1)`, `DELTA(H1,H2)`).
  - VLOOKUP / HLOOKUP: an error in `range_lookup` is the answer (recorded IronCalc HLOOKUP case).

## Verification

- Census over every formulon / IronCalc golden, old vs new: newly matching cases listed in the PR,
  none that matched before failing.
- Old-vs-new differential over generated calls of every registered function with a failing calculation
  at each position; each change must equal what the old engine answered with `NA()` there, the code
  renamed. Harvested as a permanent seeded test.
- Recorded cases kept as a fixture test.
