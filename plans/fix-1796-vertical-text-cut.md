# Vertical text cut by a stored row height keeps the end its vertical alignment names (#1796)

## Problem

In a row with a stored height, cut content keeps the end its cell's `valign` names through `align-content` on the
bounded block (rowBound.ts, viewClasses.ts). Vertical text (`rotate` 255, 180 or 90, drawn as a writing mode) is cut
along its lines, the inline axis, where `align-content` does not reach, and an overflowing line is start-aligned
whatever `text-align` says. So vertical text taller than its row always kept its start.

Reproduced in the demo on main: a 33px row with `ABCDEFGHIJK` at rotate 255, 180 and 90 under each `valign` showed
the start ("A", "AB") for every alignment.

## Fix

- `turnedCells.ts`: `textRun(rotate)` says which way a writing mode runs the text: down the cell (`vertical-rl`, rotate
  255 and 180) or up it (`sideways-lr`, rotate 90); undefined otherwise. `cellCutsAlong` / `withCutsAlong` wrap the text
  of each cell a writing mode draws with a `valign` of its own in one `span.ss-cut-along`, by cell id (as turned and
  struck text are wrapped).
- `rowBound.ts`: `keptEdgeDeclarations(valign, rotate)` gives such a cell `--ss-cell-cut-along` instead of
  `--ss-cell-cut`, mapped along the run: down keeps top→start, middle→center, bottom→end; up keeps the other ends.
- `viewClasses.ts`: a bounded block holding the wrapper is a flex container whose main axis is the text's inline axis;
  `justify-content: unsafe var(--ss-cell-cut-along)` lets the one item overflow away from the kept end, and the
  wrapper's `text-align` takes the same end so a shorter line (after a line break) is not left at the start and cut off. The container is `direction: ltr`,
  since the ends are mapped for left-to-right text and a right-to-left page would swap them.
- `cellStyleCss.ts` passes the rotation; `useStyledTable.ts` adds the wrapping pass.

Consequences, stated in the PR:
- In a stored-height row, vertical text that fits now sits where its `valign` puts it along the cell's height.
- Such a cut shows no ellipsis (a flex item's overflow takes none). Excel draws none.
- Without a `valign` of its own, vertical text keeps its start as before. Rows without a stored height are unchanged.

Left out: vertical text without a `valign` in a right-to-left page, which is mirrored on main already; placing vertical text by `valign` in rows without a stored height, where `text-align` (the horizontal
alignment) still runs along the text — a wider change to how alignment maps onto vertical cells.

## Tests

- `test_rowBound`: both runs and every alignment, and non-writing-mode angles (including abnormal ones) staying on the
  block axis; no alignment, no declaration.
- `test_turnedCells`: `textRun` for each writing mode and for angles none draws; `cellCutsAlong` wraps only writing-mode
  cells with a `valign`, ignoring malformed cells; the wrapper is the bounded block's one child.

## Verification

The demo before and after: rotate 255/180/90 × no/top/middle/bottom in a 33px row (which letters show) and short text in
a 60px row; screenshots, no console errors.
