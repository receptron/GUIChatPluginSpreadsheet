# fix: a formula whose outermost operator is + or - snaps a cancellation to 0, as Excel does

Issue #831 (part of #680).

## Rule (from Excel's recorded answers)

When a cell formula's outermost operator is a binary `+` or `-`, its result answers 0 when it is smaller
in magnitude than 8 ulps of that operator's left operand: the rule `snappedAddition` already applies to
SUM's final addition (#821). Only that last operation counts (`=1.3+1E16-1E16+0` keeps 2,
`=0+1.3+1E16-1E16` is 0). Brackets around the whole formula, a unary minus, a function call (IF, LET,
ABS, INDEX, SUM), a `*`, a `&` or a comparison at the root keep the residue. An array answer snaps
element by element against the matching element of the left operand. A cell referencing a snapped
formula reads its 0.

## Design

- `src/engine/rootAddition.ts` (pure): the text of the left operand of a formula's outermost binary
  `+`/`-`, or null when the root is anything else. Read from the formula's tokens (`formulaTokens`):
  depth through brackets, braces and structured references; a `&`, comparison or separator at depth 0
  means another root; a sign after an operator or at the start is unary.
- `src/engine/cancellationSnap.ts`: `cancellationSnapped(left, result)`, the rule on a result already
  added, with `snappedAddition` written over it.
- `src/engine/rootSnap.ts` (pure): `snappedAtRoot(expr, result)` on the evaluator's final arithmetic,
  the whole formula with every value written in: the left operand's value is the arithmetic of the text
  left of the root, so nothing is evaluated a second time (a function at the root is called once).
- `src/engine/evaluator.ts`: the final arithmetic step answers through `snappedAtRoot` only when the
  context says the formula is a cell's own (`rootEvaluation`); every nested part is evaluated through
  the calculator's other entries, which never set it.
- `src/engine/arrayEvaluation.ts`: an element of a formula over arrays is evaluated with
  `rootEvaluation` when the formula is a cell's own, so a table answer snaps element by element.
- `src/engine/calculator.ts`: the cell formula's evaluation (`evaluateAnswer`) sets `rootEvaluation`.

## Verification

- Census old vs new over every golden (each locale target and IronCalc): newly matching cases, none lost.
- Differential, old vs new, over generated formulas: root and nested `+`/`-` chains of huge, tiny and
  cancelling values, brackets, unary minus, IF, LET, `*1`, `&`, comparisons, array constants and cell
  references. Every changed answer is a root residue becoming 0 by the independently written rule;
  nothing nested changes. The generator and property stay as a permanent test.
