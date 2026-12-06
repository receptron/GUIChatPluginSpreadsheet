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
  depth through brackets, braces and structured references; a `&` or comparison at depth 0 is the root;
  a sign after an operator or at the start is unary.
- `src/engine/cancellationSnap.ts`: `cancellationSnapped(left, result)`, the rule on a result already
  added, with `snappedAddition` written over it; `mayBeCancelled(result)`, the necessary condition that
  a snapped result has at most four significant bits (the cancelled addition is exact), so the left
  operand is calculated again only for such answers.
- `src/engine/rootSnap.ts` (pure): an answer snapped against its left operand's value, element by
  element for tables, a scalar or 1x1 left operand stretched, row and column broadcast as Excel does.
- `src/engine/calculator.ts`: in `resolveFormulaCell`, after the answer, when its root is a `+`/`-`,
  the answer may be cancelled and no loop was read, the left operand is evaluated (same text passes as
  the formula) and the answer snapped.

## Verification

- Census old vs new over every golden (each locale target and IronCalc): newly matching cases, none lost.
- Differential, old vs new, over generated formulas: root and nested `+`/`-` chains of huge, tiny and
  cancelling values, brackets, unary minus, IF, LET, `*1`, `&`, comparisons, array constants and cell
  references. Every changed answer is a root residue becoming 0 by the independently written rule;
  nothing nested changes. The generator and property stay as a permanent test.
