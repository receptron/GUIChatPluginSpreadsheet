# fix: a database function whose computed criteria hold its own formula finishes (#751)

Found during #676.

## Goal

`=DSUM(A1:A3,1,A1:B7)` in A5, with a criteria row that names no database field, never returns: the computed criteria calculate A5's formula text, which is the same DSUM, outside the calculator's circular guard. It must finish and answer as the engine answers any circular reference (`#REF!` on the loop, the loop reported).

## Approach

- `computedTest` (functions/database.ts) calculates a criteria cell's formula only when that same criteria cell's formula is not already being calculated further up the stack. A test that finds it already under way reads it as a circular read does on the first calculation: 0, so the record fails.
- The decision is a pure helper in its own file (`functions/reentryGuard.ts`): run an evaluation for a key unless one for the key is under way, the set of keys injected; the key is taken back when the evaluation throws.
- The key is the criteria cell: its sheet (the criteria argument's, or the calculating cell's) and its address.
- The loop itself is already found by the calculator (the criteria range read reads the cell), so the second calculation answers `#REF!`; nothing else changes.
- `gridReadGenerator.ts` placed formulas mostly beside the ranges so that they seldom read their own cell; once the fix lands the generator may place them anywhere.

## Verification

- Pure tests of the guard both ways (first entry, re-entry, nested different keys, a throw).
- Engine tests: the minimal workbook and the shapes from the issue answer `#REF!` within a bound.
- Old-vs-new differential over generated workbooks (formulas inside their ranges, computed criteria likely), the old side under a timeout: every workbook the old tree finishes answers the same on the new one.
- Census over the oracle goldens mentioning a database function: no recorded answer changes.
