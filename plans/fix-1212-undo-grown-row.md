# fix: undo an edit that lengthened a row (#1212)

Part of #680. Follows #1208 (#1214).

## Problem

Since #1214 the cell editor saves into a drawn cell past the end of a short row (or a spilled row
past the last stored row) by padding the row with `null`. `cellChanges` treats any change of a
row's length or of the row count as a change of the workbook's shape and answers null, so
`useEditHistory.record` clears the whole history: that save cannot be undone, nor can any earlier one.

## Decision: undo restores the exact workbook

The issue leaves open whether undo writes the cell's empty value back (row stays padded with `null`)
or restores the row's original length. Exact restore is taken: undo gives back the stored JSON as it
was, as every other undo here does, and a JSON apply that lengthens rows (same rule) leaves no stray
empty row behind after its undo.

## Rule (in `src/vue/cellChanges.ts`, pure)

- An edit may **grow** a sheet: same name/functions, no fewer rows, no row shorter. Shrinking, or any
  other shape change, stays unrecordable (null), as now.
- When a sheet grew, each of its changed cells carries `grown`: the sheet's row count and that row's
  length, before and after.
- A grown sheet is recordable only when every row whose length changed holds a changed cell, and the
  sheet has at least one; otherwise padding alone would go unrecorded, so the edit answers null.
- A step checks a grown change's row count and row length against the side it expects, besides the cell,
  and writes the other side's lengths: undo cuts the rows and the row back, redo pads them again
  (rows with `[]`, cells with `null`).
- Unchanged-shape edits behave exactly as before.

## Verification

- Unit tests both ways: growth by a row, by a cell past the end, both; shrink and padding-only edits refused;
  a step refused when the lengths no longer match.
- Old vs new differential over generated same-shape and shrinking edits (identical answers), growth
  answers explained by the rule.
- The generated edit-run property (undo all gives the first workbook, redo all the last) extended
  with edits written past row ends and past the last row.
- Browser: `[[A],[B,C]]`, edit B1, undo gives the original, redo gives the edit.
