# Pivot field editor in the View (#1180, part 4)

Closes #1180's last item (Part of #1114): the View lets a person rearrange a pivot's fields as Excel's
PivotTable Fields pane does, writing the sheet's `pivots` entry back, so the pivot is drawn again.

## Behaviour

- When the active sheet has pivots, a "Pivot fields" bar lists them by anchor (`Pivot at B2`).
  Choosing one opens its field editor below the table; choosing it again closes it.
- The editor shows the source's fields (its header row, as stored) and four areas: Filters, Columns,
  Rows, Values. A field is dragged (HTML drag and drop) from the field list or an area into an area,
  or back to the field list to take it out. Each value field has a function menu (the twelve of
  `PIVOT_FUNCTIONS`). A field already in Filters, Columns or Rows moves there from its old area (Excel
  keeps a field in one of them); a field dropped on Values is added (a field may be summarised twice).
- An edit that would leave the pivot without a row field or a value field is refused with a short
  note, since the pivot could not be drawn; Excel draws an empty shell there instead, which here would
  be a pivot the reply names as unreadable.
- Each change is saved as any edit is (`persistSheets`), one at a time while a save runs, as the tab bar
  does. A filter's chosen items are kept while it stays in Filters and dropped when it leaves.
  A saved change clears the card's undo history, as a sheet tab change does: a pivot's entry is part
  of the workbook's shape, which no cell step can undo, and Undo must not take back an older cell edit
  in its place.

## Pieces

- `src/vue/pivotFieldMoves.ts` (pure): a pivot entry's areas, and the entry after a move, a removal
  or a function change; why a change is refused.
- `src/core/pivotSourceHeader.ts`: the source's stored header row (shared with `pivotProblems.ts`,
  which already reads it).
- `src/vue/PivotFieldEditor.vue`: the panel; `src/vue/usePivotEditor.ts`: which pivot is open and the
  save.
- Messages in every language file.

## Verification

- Unit and generated tests of `pivotFieldMoves.ts`: after any sequence of moves, no field is in two of
  Filters / Columns / Rows, the pivot stays readable by `readPivotTables` unless the move was refused,
  and keys other than the areas are kept.
- The demo in a real browser: open the editor, drag a field between areas, change a value function,
  see the pivot redrawn and no console errors; screenshot kept.
