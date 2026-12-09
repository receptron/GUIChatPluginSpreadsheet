# Arrow keys over merged blocks (#1299)

## Problem

The arrow keys move the cell editor one cell at a time with no regard to `merges`, so stepping into a merged block opens a
cell the block covers, one the table does not draw, and a save writes it.

## Rule (Excel's)

`nextCellPastMerges` (`src/vue/mergedNav.ts`, pure), built on `nextShownCell` (#1298):

- A cell landed on inside a block gives way to the block's top-left cell, so stepping in from any side selects the block.
- The block the editor is in is passed over, so the next press leaves it past its far edge, in the editor's row or column.
- A block none of whose cells show (all its rows or columns hidden) is passed over whole; one with any cell shown is landed on,
  even when its top-left cell is in a hidden column, since the table draws the block in the columns that show.
- With no blocks it is `nextShownCell` exactly.

`useMiniEditor` takes the sheet's blocks (`mergedBlocks`); `View.vue` passes the blocks it draws.

## Tests

`tests/vue/test_mergedNav.ts`: entering from each side, leaving each way, block to block, grid edges, a hidden top-left cell,
a wholly hidden block; generated (seeds printed): equality with `nextShownCell` without blocks, and with disjoint blocks the
result is a block's top-left cell, never back inside the block left, and never a hidden cell outside a block.
