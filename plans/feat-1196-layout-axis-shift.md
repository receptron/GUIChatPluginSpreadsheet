# Sheet layout follows row and column insert and delete (part of #1196)

## Problem

Inserting or deleting rows or columns (`withAxisChange` in `src/core/axisEdit.ts`, reached by the edit ops of #1283 and the
heading menu of #1286) moves a sheet's cells, merges, array formulas, conditional formats, pivots, data tables and unlocked
ranges, but not its `columns`, `rows` or `freeze` (#1101). A hidden row stays at its number while the data moves past it, so
SUBTOTAL 109 and the card hide a different row after the edit.

## Rule (Excel's, as references move)

- Each `columns`/`rows` entry's span moves as a reference's span does (`shiftedSpan`, `src/engine/axisShift.ts`): an insert at
  or before its first index moves it, an insert inside it widens it, a delete shrinks it, and an entry whose rows or columns are
  all deleted is dropped. Its width, height and hidden flag stay as written. An entry whose span the layout reader cannot read is
  kept as written, so the reply still names it; one with a readable span but unreadable parts moves with its span, since the reply
  names it by its place in the list and the agent's fix then lands on the row it was written for.
- `freeze` counts the rows and columns frozen from the top left: an insert at or above the last frozen one adds the inserted
  count, a delete takes away the frozen ones it removes, as Excel's frozen pane moves with its cells.
- Only the changed sheet's layout moves, in `movedSheet`, beside its merges and array formulas.

## Where

- `src/core/sheetLayoutShift.ts` (pure): `shiftedLayout(sheet, change)` gives the moved `columns`, `rows` and `freeze`.
- `src/core/sheetLayout.ts` exports its entry span readers so the shift reads an entry exactly as the layout does.
- `src/core/axisEdit.ts` `movedSheet` applies it.

## Tests

- Unit: insert before, inside and at the end of a span; delete before, overlapping either end, inside and over a span; freeze
  above, at and below the line; unreadable entries and fields kept; sheets without layout unchanged.
- Through `withAxisChange`: a hidden row keeps hiding the same data row after an insert or delete above it, and SUBTOTAL 109
  answers the same.
- Generated: for every index the change keeps, the resolved layout parts at its new index equal the parts at its old one.
