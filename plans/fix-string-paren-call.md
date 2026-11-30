# fix: a `)` inside a string argument (#273)

## Problem

`evaluateFormula` decides whether the whole formula is one call `NAME(...)` by counting the
parentheses in its argument text, string literals included. `=LEN("a)")` therefore reads as
"the call closes early". The formula goes down the expression path, whose call scan does skip
literals, finds `LEN("a)")`, and hands the whole formula back to `evaluateFormula`. This repeats
until the stack overflows, and the cell shows `#ERROR!`. Every accounting format
(`#,##0.00_);(#,##0.00)`) passed to TEXT hits it.

## Scope

All other parenthesis scanners in the engine already skip literals (`stripOuterParens`,
`percentOperandStart`, `splitArguments`, `concatPrecedence`, and the expression path's call scan).
Only this check is changed.

## Change

- `src/engine/callExtent.ts`: `closesBeforeEnd(argumentText)`, a pure function. It counts
  parentheses over `maskStringLiterals(argumentText)`, so text inside `"…"` and `'…'` counts for
  nothing.
- `evaluator.ts` uses it in place of the inline loop.

## Verification

- A differential run of the old loop against the new function over generated text: identical on
  every input without quotes. Every difference goes away once the literals are masked.
- `tests/engine/test_callExtent.ts`: both directions of the function, the formulas from the issue,
  and a generated property (inserting a literal of brackets anywhere changes nothing).
