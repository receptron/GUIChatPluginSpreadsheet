# Fix #643: operators over text

## Rules (Excel)

- `%` takes a string literal as its operand: `="7"%` is 0.07, `="x"%` is `#VALUE!`.
- A text value that alone fills brackets is an arithmetic operand where the brackets stand: `=-(B1)` with
  B1 = `abc` is `#VALUE!`, with B1 = `5` it is -5.
- Unary `+` is an identity and does not coerce (formulon `apply_unary`; recorded `=+""`, `=+TRUE`,
  `=TYPE(+"3")`): `=+"abc"` is the text, `=+TRUE` the logical.

## Change

- `percentOperator.ts` — `percentOperandStart` returns the opening quote of a string literal before `%`.
- `textArithmetic.ts` — `bracketedSpan` widens a literal over brackets that hold only it before testing
  for a neighbouring arithmetic operator.
- `unaryPlus.ts` (new, pure) — `withoutUnaryPlus` drops every unary `+` outside a string literal or quoted
  name; `evaluateFormula` applies it first.

## Verification

- `tests/engine/test_operatorsOnText.ts`: the pure rules both ways, and the formula answers that change
  and those that must not.
- Old/new differential over generated operator formulas (number, text, numeric text, logical and blank
  cells; `+ - * / ^ & = < > <>`, brackets, `%`, unary signs, SUM/ABS/LEN/N/VALUE/IF): every differing
  formula contains a unary `+`, a `%` after a literal, or bracketed text, and each sampled one is Excel's answer.
- The formulon and IronCalc golden sets, old against new: only fixes, no case newly failing.
