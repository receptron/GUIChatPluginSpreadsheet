# fix: an operator over two errors answers the left one (#385)

## Problem

Excel evaluates an operator's left side first and answers its error, so `=1/0+NA()` is #DIV/0!. The evaluator substitutes operands in stages (calls, written errors, brackets, references, text read as numbers, the arithmetic) and threw at the first error of the stage it was in. An errored call beat an error to its left, and references were checked from the right: `=A1+A2` answered A2's error.

## Rule

When the operand written at `p` fails, the operands Excel evaluates before it are the ones a precedence parse of the text before `p` leaves on its operand stack (in `1+2*3-4/X`: `1+2*3` and `4`). They are evaluated in order, and the first that errors is the answer; if none does, it is the operand's own error.

## Change

- `leftOperands.ts` (pure): `operandsLeftOf(prefix)`, a shunting-yard over the text before the operand. It handles Excel's precedence (negation, `^`, `* /`, `+ -`, `&`, comparisons, all left-associative), literals, error values, sheet names, exponents, array constants and brackets. It returns null for a text it does not follow, and the error is then kept as it was.
- `errorOrder.ts`: `errorAnsweredAt(expr, at, code, evaluate)`. Literals and numbers are not re-evaluated.
- `evaluator.ts`: each place that threw an operand's error goes through `failureAt`:
  - an errored or throwing call;
  - a written error;
  - a bracketed part (now evaluated left to right);
  - a reference (the leftmost errored one);
  - text that is not a number beside an arithmetic operator.
  It rethrows the same error object when the answer does not change.
- `textArithmetic.ts`: `nonNumericTextAt`, where that text is. `textOperandsAsNumbers` is unchanged in what it answers.
- `errorLiterals.ts`: `firstWrittenErrorAt` and `errorLengthAt`.

Only a formula about to answer an error takes the new path. Every other formula is evaluated as before.

## Left out

- Two operator errors with no error operand before them inside the final arithmetic, such as `=1/0+(-1)^0.5`, where the power throws first. Fixing that needs a value-level evaluator.
- A comparison whose side is an operator error answers FALSE (`=5="3"/0`). This is already wrong on main and is a separate defect.

## Tests

- `tests/engine/test_errorOrder.ts`:
  - `operandsLeftOf`, both what it reads and where it gives null;
  - `errorAnsweredAt` with an injected evaluator;
  - formula cases;
  - a generated check against a model of Excel's left-first arithmetic, with the seed printed.
- Differential run against main over generated expressions: no answer that was not an error changed; every changed answer is an error that now matches the model.
