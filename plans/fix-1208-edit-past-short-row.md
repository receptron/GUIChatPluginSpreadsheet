# fix: edit a drawn cell past the end of a short row (#1208)

Part of #680.

## Problem

The table is drawn as wide as its widest row, and as long and wide as any spilled table, but the cell
editor only opens on a cell its row actually stores. `useMiniEditor.openMiniEditor` returns when
`normalizedData[row][col] === undefined`, so B1 of `[[A],[B,C]]`, or a cell a spill covers past the
stored rows, is drawn but cannot be edited. Excel and Sheets edit such a cell as an empty one.

## Widened view: the same rule elsewhere in the View

| Path | Assumes stored row length? | Decision |
|---|---|---|
| Click opens the cell editor (`openMiniEditor`) | yes | **fix**: open any cell of the drawn grid; a cell the row does not store reads as empty |
| Arrow keys move the cell editor (`isWithinSheetBounds`) | yes: stops at the end of the row it is on, and at the last stored row | **fix**: move within the drawn grid (rows and widest row of the calculated sheet, spills included) |
| Save from the cell editor | already pads with a hole (`row[col] = …` past the end) | **fix**: pad with explicit `null` (what a hole is saved as), other cells untouched |
| Click with the JSON editor open (`selectCellInEditor`) | yes | unchanged: a cell with no JSON has nothing to select |
| Selection, copy, find, filter | read the calculated grid with `?.` | unchanged: already grid-wide |
| Paste, delete, fill, cell formatting | not in the View | n/a |
| Undo of a save that pads a row (`cellChanges`) | treats a longer row as a shape change and clears the history | **left out**: a separate rule (what undo of a grown row restores); follow-up #1212 |

## Design

Pure rules in `src/vue/editableCell.ts`:

- `gridSizeOf(rows)`: rows and widest row of what is drawn.
- `isInGrid(size, row, col)`: a whole-number address inside that grid.
- `storedCellAt(rows, row, col)`: the stored cell, or `null` where the row stores none.
- `withCellWritten(rows, at, cell)`: rows with `cell` written at `at`, adding empty rows and padding
  the row with `null` up to it; every other cell and row kept as it was.

`useMiniEditor` takes a `drawnGrid` getter (the View gives the calculated values' grid) and routes
open, arrow navigation and save through these. `isWithinSheetBounds` is replaced by `isInGrid`.

## Verification

- Unit tests both ways for each rule (normal, past a short row, outside the grid, malformed input).
- Old vs new differential over generated sheets for the bounds rule and the save write.
- Browser check on the demo before and after: click B1 of `[[A],[B,C]]`, type, save; arrow keys.
