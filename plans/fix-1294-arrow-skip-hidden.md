# Arrow keys skip hidden rows and columns (#1294)

## Problem

With a column or row hidden by the sheet layout (#1101), the arrow keys move the cell editor onto it, a cell the table does
not draw, and a save writes it. Excel and Google Sheets pass over hidden rows and columns.

## Rule

`nextShownCell` (`src/vue/keyboardNav.ts`, pure): from the editor's cell, the next cell that way the table shows, skipping
the rows and columns it leaves out. Up or left with none shown stays on the cell (as at row 1 or column A today); down or
right with none, nothing happens (as past the last row today). A cell the grid no longer reaches (it shrank under the editor)
moves exactly as before.

What is left out is what the table leaves out: the layout's hidden rows (bar those a merged block keeps drawn), the rows the
card's filter hides, and the layout's hidden columns. `View.vue` passes it to `useMiniEditor` as `isHiddenCell`.

## Tests

`tests/vue/test_keyboardNavHidden.ts`: each direction over hidden rows and columns, edges with nothing shown, a generated
property (seed printed) against a direct walk, and, with nothing hidden, equality with the one-step move the editor made
before over every key, size and start including off-grid ones.
