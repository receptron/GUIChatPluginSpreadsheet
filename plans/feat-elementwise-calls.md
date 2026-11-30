# feat: functions that take one value answer element by element over an array (#291)

## Problem

`=IF(A1:A3>0,"Y","N")`, `=ABS(A1:A3-1)`, `=LEN(C1:C3)` were `#VALUE!`; `=ROUND(A1:A3/3,1)` answered
its first element; `=SUM(IF(A1:A3>0,B1:B3))` was `#VALUE!`. Excel evaluates a function that takes one
value in an argument element by element when it is given an array there.

## Change

- `registry.ts`
  - `ELEMENTWISE_FUNCTIONS`, `isElementwise`: the functions that take one value in every argument.
  - `ERROR_READING_FUNCTIONS`, `errorElementsFor`: IF, IFERROR, IFNA and the IS functions get an
    error element written out (`IFERROR(#DIV/0!,"x")`). For any other function, an error element is
    the element's answer.
  - `CALL_NAMES.answersTable(name, call)`: an elementwise call answers a table when its arguments
    hold an array, so `SUM(IF(range...))` and `IF(range...)*2` read it as one.
- `arrayExpression.ts`: `argumentArrayOperands(call)`, the array operands in a call's arguments.
- `arrayEvaluation.ts`
  - `evaluateCallOverArrays`, the call evaluated element by element. It reuses the machinery of
    `A1:A3*2`: each operand is replaced by its element and the call evaluated.
  - It stays on the old path when there is no range and every array is a single value (`INDEX` that
    answered one cell), or when an operand throws. Either way the function reads its arguments as
    before and catches what it catches.
- `evaluator.ts`: an elementwise call with array operands goes there before its handler.

## Verification

- A differential against main of generated nested calls of elementwise functions over values,
  single references and non-table calls (`SUM(A1:A3)`, `INDEX(...)`). Identical across seeds; the
  generator's first runs found the two fallbacks above.
- `tests/engine/test_elementwiseCalls.ts`: lifting per family, broadcasting, errors, single values,
  the list, and a generated check that each element of `F(range)` is `F(that cell)`.
- The real app (a sample with these formulas).
