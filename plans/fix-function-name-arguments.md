# A function's name as a function argument (#404)

## Problem

GROUPBY, PIVOTBY and ROLLING took any registered name as their function and called it with one argument, so a function that needs more (`=GROUPBY({1;2},{3;4},IF)`) failed as `#ERROR!`. MAP, BYROW, BYCOL, REDUCE, SCAN and MAKEARRAY took only a written LAMBDA, so Excel's eta-reduced form (`=BYROW(A1:B2,SUM)`) was `#VALUE!`.

## Fix

- One resolver, `functionArgument` in `let-lambda.ts`, reads every function argument. It accepts a LAMBDA with the wanted number of parameters, or the name of a function whose registered bounds take that many arguments. Anything else is `#VALUE!`.
- `takesArgumentCount` (`src/engine/functionArity.ts`) is the pure rule for the bounds.
- `aggregatorFor` (GROUPBY, PIVOTBY, ROLLING) and the LAMBDA helpers all go through it.

## Tests

`tests/engine/test_functionArguments.ts`:
- each LAMBDA-taking function given a name;
- names that cannot take the arguments;
- a sweep over every registered function: the name answers what `LAMBDA(…, NAME(…))` answers, or `#VALUE!` when the bounds refuse.
