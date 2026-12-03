# Fix: a loop through a table, across sheets and while the table is being calculated (#505)

## Problem

A formula that may spill is calculated early when a read needs the cells its table could reach (#499, #504). Two kinds of read still go ahead without the table and nothing records them:

1. **The table is being calculated.** Something it reads reads back into the cells it will spill into. `ensureSpillsReaching` skips a candidate that is being calculated, so the read sees an empty cell, and no loop is found when the table then spills there. One sheet: `A1 =SEQUENCE(B1+2)`, `B1 =A2` answers `1;2` and 0. Across sheets this is #505's case seen from the table's own sheet: `S2!A1 =SEQUENCE(S!A1+2)`, `S!A1 =S2!A2` shows `1;2` on S2.
2. **The early calculation is on another sheet.** Each opened sheet keeps its own cells being calculated, its own loop reads and its own undo journal. A table calculated early on S2 that reads a cell of S still being calculated is not seen as blocked, so it keeps the answer built from that read. `S!A1 =S2!A2`, `S!B1 =S2!A1`, `S2!A1 =INDEX(S!A1,1)`, `S2!A2 4` shows S!B1 0 while S2!A1 is 4.

The rule is the one #471 and #504 set: every cell of a real loop answers `#REF!`, whatever sheets it crosses, and nothing that is not a loop does. A layout split across sheets answers as the same layout on one sheet.

The issue's first example (`SEQUENCE(S!A1+1)`) is not a loop: the table built from 0 is one cell and never reaches A2, and the same layout on one sheet answers 0 and 1. That stays.

## Change

- `spillProbe.ts`: a workbook-wide record, shared by every sheet one calculation opens: the undo journal, the cells being calculated and the cells read while being calculated, each by a key naming its sheet.
- `calculator.ts`:
  - `openSheet` takes the shared record; the per-sheet journal and loop reads go. A sheet still keeps its own set of cells being calculated for finding a loop on itself.
  - An early calculation is blocked by a read of a cell being calculated on any sheet, and undoing it puts back what it changed on every sheet, the errors it reported included.
  - A read the table being calculated could spill into is recorded as a read without that table, as a read past a deferred table is, so the loop is found when the table spills there.

## Tests

- The cases above, each on one sheet and across two sheets, in both sheet orders.
- Generated: workbooks whose columns A–B are one sheet and C–D another, references across written with the sheet, tables spilling down only. Each answers as the same cells on one sheet.
- Differential: main against the branch over generated one-sheet and two-sheet workbooks; every changed answer is a loop cell or reads one, or a cell main answered from a still-calculating cell.
- The app run once: a two-sheet workbook with the loop, through the plugin's view.
