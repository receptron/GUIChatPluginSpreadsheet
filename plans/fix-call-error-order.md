# An error an array-operand call answers comes after an error to its left

## Problem

`=1/0+LET(x,1,NA())` is `#N/A`; Excel's left-to-right reading (#391) answers `#DIV/0!`. A call that may answer a table (LET, LAMBDA calls, MAP, REDUCE, SCAN, BYROW, MAKEARRAY, INDEX, XLOOKUP, …) is an array operand. Its expression is evaluated element by element in `arrayEvaluation.ts`, where `evaluateElement` returned the first operand element that was an error. It never looked to the element's left, so the #391 rule in the evaluator was never reached.

## Design

`evaluateElement` writes an element that is an error in its place (its code, as an error written in a formula) and evaluates the element's formula as any formula is. The evaluator then answers the leftmost failure, exactly as for an error written there. An error element alone (`{1,#N/A}*2`) still answers itself.

## Tests

`tests/engine/test_callErrorOrder.ts`:
- every call kind swept, with the error on the right, on the left, and in brackets;
- array elements;
- a generated check that an operator chain answers as the same chain with each call written as the one value it answers.

The generated check fails on main.
