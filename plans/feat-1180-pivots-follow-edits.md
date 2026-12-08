# Pivots follow row, column and sheet edits (#1180, part 1)

Part of #1180 (Part of #1114). The first of the #1180 follow-ups, done first because it is a
correctness gap: a sheet's `pivots` entries hold a `source` range and an `at` cell as text, and
neither moved when rows or columns were inserted or deleted, or when a sheet was renamed or deleted.
After inserting a row above a pivot's source, the pivot read one blank row and lost its last data row;
after renaming the source's sheet, it could not be read at all.

## Rule

A pivot moves as the cells it names move, read with the same reference rules as formulas
(`src/engine/referenceShift.ts`, `src/engine/sheetReferenceEdit.ts`):

- `source` (on any sheet, its prefix read like a formula's) grows, shrinks or moves with its cells,
  as a range in a formula does. A source whose every cell is deleted, or whose sheet is deleted,
  becomes `#REF!`: the pivot is kept, cannot be read, and the reply names it, as Excel keeps a pivot
  whose source is gone and reports that its reference is not valid when refreshed.
- `at` (on the pivot's own sheet) moves with its cell. When its cell is deleted the pivot is removed
  with it, as a spill formula is removed with its cell.
- A sheet rename rewrites `source`'s prefix like any formula's.

Excel refuses to insert or delete rows that cut through a drawn pivot table. Here the pivot is drawn
as a spill from its anchor, so it is treated as one: its anchor moves and it is drawn again. Reading
its drawn extent would need a calculation inside an edit that is otherwise pure over the stored text.

## Pieces

- `src/core/pivotShift.ts` (pure): a sheet's `pivots` after an axis change, and after a sheet change.
- `src/core/axisEdit.ts`, `src/core/sheetEdit.ts`: call it beside the conditional formats.

## Verification

- Unit cases in both directions (insert / delete, rows / columns, other sheet's source, a quoted sheet
  name, the anchor deleted, the source deleted, entries that cannot be read kept as written).
- Generated property: for random sources, anchors and changes, a pivot calculated after the edit
  draws the same table as before the edit when the change does not touch the source's cells, and an
  insert followed by the matching delete gives every pivot back unchanged.
