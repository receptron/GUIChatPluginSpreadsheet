# Fix: one reference reader for conditional-format rule formulas (#1188)

## Problem

`movedFormula` (src/core/ruleFormula.ts) keeps its own token reader to move a rule's formula to each cell
of its range. It reads the sheet names of a 3-D reference (`Jan:Mar!A1`) as a column range and moves
them, reads a table's column name (`Table1[A1]`) as a cell, and misses a range written with spaces
(`A : A`). The engine already has a shared reader (`withReferencesOffset` in src/engine/referenceShift.ts)
that reads all of these.

## Approach

- Delete the second reader. `movedFormula` copies through the shared reader and adds one step: a
  reference whose first end names no sheet is put on the rule's sheet; a reference moved off the grid
  stays a bare `#REF!`, as today.
- The shared reader skips the reference a bracket qualifies (`[1]Data!A1`). That is right for row and
  column insertion (another workbook does not change) and wrong for copying, where Excel moves its
  relative parts. Copying now passes the bracket run and reads the reference after it.
- `Offset` in ruleFormula.ts duplicates `CellOffset`; use the shared type.

## Verification

- Old `movedFormula` and old `withReferencesOffset` copied verbatim into a scratch harness, run beside
  the new code over generated formulas without the fixed shapes; whole outputs compared. Every
  difference explained by the rule.
- The fixed shapes come out as Excel copies them.
- Generator and property kept as a permanent test in tests/core/test_ruleFormula.ts.
