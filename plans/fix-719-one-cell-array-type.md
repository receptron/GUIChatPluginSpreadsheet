# TYPE of a one-element array (#719)

## Problem

Wherever the engine holds an answer, a one-cell table becomes its value (`normalizedValue`). A cell showing a one-cell spill is right to show the value, but TYPE then sees a number or a text where Excel sees an array: `TYPE(REGEXEXTRACT("abc","b",1))` is 2, `TYPE(SEQUENCE(1))` 1, `TYPE({1}+1)` 1; Excel answers 64 for each.

## Layer

The collapse happens in four places: a function's answer in the evaluator, an expression over arrays, a function lifted over arrays, and a LET or LAMBDA value. Keeping the table in all of them (Excel's own model) would change what every caller of `evaluateValue` receives, the spill writer and every function that reads an argument's value included. Only TYPE's answer depends on the shape, so the rule goes where TYPE reads its argument:

- `EvaluatorContext.keepsOneCellTable`: set only by a new `evaluateTable` read, which TYPE uses. Every other read is unchanged, and the flag does not reach the argument's own sub-expressions, which are read through the calculator's fresh context.
- `oneCellTables.ts` (pure): whether a one-cell answer stays a table. A function's answer does when the function always answers an array in Excel (SEQUENCE, SORT, FILTER, REGEXEXTRACT when it answers an array, …) and its handler answered one. Functions that may answer a reference (INDEX, XLOOKUP, OFFSET, INDIRECT, TAKE, DROP, ROW, COLUMN, …) and the engine's own non-Excel functions are left out.
- An expression over arrays and a lifted call keep a one-cell answer when one of their operands is an array constant or such a call; a range of one cell is a reference and does not count.

## Not done

Keeping one-cell tables everywhere, so that a LET name or a LAMBDA result holding `SEQUENCE(1)` is 64 too, and reference-answering functions follow Excel's reference rules. Assessed in the PR, not lifted.

## Verification

- Census over all goldens, old against new: no case that matched stops matching.
- Old against new over generated formulas for every function and operand kind: only TYPE answers move, each to 64 by the rule above; generator and property kept as a test.
- The demo in a browser: ordinary cells and spills render the same.
