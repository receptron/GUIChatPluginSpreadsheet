# Arithmetic fails operator by operator, as Excel does (#414)

## Problem

The evaluator runs an arithmetic expression as JavaScript. JavaScript answers Infinity or NaN without saying which operator failed, so every such result was read as `#DIV/0!` (`=1E300*1E300` should be `#NUM!`). A power throws its error as soon as it is taken, so it won over a division by zero to its left (`=1/0+(-1)^0.5` should be `#DIV/0!`).

## Approach

- `src/engine/arithmeticOrder.ts`: a pure reader of the expression handed to JavaScript (numbers, `+ - * /`, brackets, `__pow(base)(exponent)`). It calculates operator by operator with the left operand's error first: division by zero is `#DIV/0!`, a non-finite result `#NUM!`, a power by POWER's rules. It answers null for anything it does not read.
- `evaluator.ts` (`evalValidatedExpression`): a number answer, or a power's thrown error, is checked with it. Its error, if any, is the answer. A finite answer it finds no error in is returned exactly as JavaScript calculated it.
- An intermediate overflow hidden in a finite answer (`=1/(1E300*1E300)` was 0) is `#NUM!` too.

## Verification

- Old against new over generated arithmetic: no value changes. The only changes are between `#DIV/0!` and `#NUM!`.
- `tests/engine/test_arithmeticOrder.ts`:
  - the reader in both directions;
  - the reported formulas;
  - a generated check against a model that calculates the expression tree it was built from.
