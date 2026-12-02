# A reference through IF, CHOOSE, IFS, SWITCH, LET and INDEX (#492)

## Rule

Where a function needs a reference itself, an argument that is a choosing call or an INDEX call is the reference that call answers. The choice is the function's own (`choiceOutcome.ts`, read through `chosenOf`), so the two cannot disagree.

## Steps

1. A pure walk, `referenceThroughChoice.ts`: an argument's text, out of its brackets, followed through each chosen argument to a reference, an OFFSET, INDIRECT or INDEX call resolved, or to nothing. The readers are injected.
2. `namedReference` (reference-calls.ts) uses it, so ISREF, ISFORMULA, FORMULATEXT, SHEET, SHEETS and AREAS read through. ROW, COLUMN, ROWS and COLUMNS read their argument through it too.
3. The range operator: a choosing call beside `:` is replaced by the reference it answers before the formula is read, as an INDEX call there already is, unless it sits inside a choosing, LET or LAMBDA call (that piece is read when evaluated, so a branch not taken is never decided).

## Left out

IFERROR and IFNA, OFFSET's first argument, and a choosing call decided by an array.

## Tests

`tests/engine/test_referenceThroughChoice.ts`: the walk over generated nestings, each answer against the reference written directly; the issue's formulas; a branch not taken is not read.
