# Fix: an early calculation that read past a table not spilled yet (#514)

## Rule

Outside loops, the calculated sheet is a fixed point: every formula's answer equals the formula
evaluated again over the final values of the cells it reads.

## Cause

A formula that may spill is calculated early when a read needs the cells its table could reach
(`ensureSpillsReaching`, #504). That early calculation can itself read where another table has not
spilled yet, because that table is being calculated or waits for a cell that is. The early answer is
kept, and nothing calculates it again once the table spills. In the issue, C2 `=INDEX(B2,1)` is
calculated early while A1 reads C3, before B1's table reaches B2, and keeps 0.

The table later spilling where the read went is noted as a possible loop (`noteLoopsThroughTable`),
so the first calculation knows something was read too soon. When the traced calculation then finds
no loop, the first calculation's answers were returned as they were.

## Change

- `tableReach.ts` (pure): how far each formula's answer reached (its cell and the cells its table
  spilled into), whether an earlier calculation found a formula stopping short of an area, and
  whether two calculations reached the same cells.
- `calculator.ts`:
  - Each calculation records every formula's reach, an error answer included.
  - A sheet whose first calculation closed a possible loop is calculated again knowing the reach the
    last calculation found. An early calculation of a formula known not to reach the cells read is
    left out, so the formula is calculated in its turn. This repeats while what is known changes,
    keeping what is known of formulas a calculation did not need, up to a fixed number of times.
  - The traced calculation that finds real loops uses the same knowledge.
  - A table calculated while an early calculation runs stays a candidate for later reads, since
    undoing that early calculation undoes it too. Before, it was dropped, and a later read past it
    went unnoticed.
- A sheet whose first calculation closes no possible loop is calculated once, as before.

Considered and dropped: making an early calculation wait for the table it read past. A table that
may spill into an area often does not, and waiting on it turned answers that were right into stale
ones; the generated check found workbooks that only the branch got wrong.

## Verification

- The issue's sheet, on one sheet and across two sheets in either order; a real loop through the
  waiting table is still `#REF!`.
- A generated property over workbooks of chains, tables and early calculations, on one sheet and
  split over two: every formula cell outside a reported loop equals its formula calculated alone over
  the final values (`FIXED_POINT_SEED`).
- Main against the branch over generated workbooks: every workbook whose answers change is a fixed
  point on the branch.
- The plugin entry point driven once.
