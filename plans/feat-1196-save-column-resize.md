# Save a dragged column width (part of #1196)

## Problem

Dragging a column letter's edge on the card resizes the column only on the card. The width is gone on the next load, and the
Excel download and the agent never see it, though the sheet layout (#1101) stores widths in `columns`.

## Rule

- A drag that ends at a new width writes `{"column": "<letter>", "width": <px>}` into the sheet's `columns`, in whole pixels
  within what the layout reads. The column's earlier entries that the layout reads, without a problem, as its width and nothing else are dropped (an entry it cannot read stays, so the reply still names it), so repeated drags do not
  grow the list; ranges and entries setting more than a width stay, and the new entry, being later, wins.
- A double-click on the edge, which gives the column its content's width back, drops those same entries. A range entry still
  widening the column stays, so the column comes back at that width on the next load.
- Nothing is written to a protected sheet (Excel refuses resizing a protected sheet's columns unless its protection allows it,
  which the workbook's `allow` cannot say yet), when `columns` is there but not a list, or when nothing changes.
- The write is persisted as a cell edit is, but not recorded for undo: the card's undo history holds cell edits only, and
  recording a layout-only change clears it, which would throw away the cell edits that can still be undone. Undoing a resize
  needs the history to hold layout changes (a follow-up).

## Where

- `src/core/columnWidthWrite.ts` (pure): `withColumnWidthWritten`, `withSheetColumnWidth`.
- `src/vue/useColumnWidthSave.ts` saves; `src/vue/useColumnResize.ts` reports the width a drag ends at, or a double-click.

## Tests

`tests/core/test_columnWidthWrite.ts`: writing, replacing, keeping other entries, bounds, dropping, refusals, and a generated
property (seed printed): every other column's resolved parts are unchanged, the column keeps its hidden flag, and reads the
width written.
