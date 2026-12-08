# Walk only the spill candidates that can reach a read (#1118, part of #559)

## Problem

Every cell read calls `ensureSpillsReaching(row, col)` (`sheetSpills.ts`), which walks every pending
spill candidate of the sheet to find those above and to the left of the cell, then filters the whole list
to drop the calculated ones. `spillsPendingReaching` walks the whole list too. With a candidate per row
(an XLOOKUP per row), a formula per row costs time in proportion to the square of the rows: the
`lookups`, `formulaKeyLookups` and `columnFormulas` bench shapes.

## Rule (`src/engine/pendingCandidates.ts`, pure)

- The candidates are listed in reading order, so those at or above a row are a prefix of the list,
  found by halving (`endOfRowsUpTo`). Those below were skipped by the walk anyway.
- A candidate calculated while no probe is open stays calculated for the rest of the calculation: only
  an undone probe takes a calculation back (`journal.note(() => evaluated.delete(...))`), and with no
  probe open there is nothing to undo. So the walk starts after the leading run of such candidates
  (`firstUnsettled`), dropped for good, instead of filtering the whole list on every read. A calculated
  candidate left inside the run is still skipped by the walk's own check, as before.

Every candidate the walk visits, in the same order, and every decision it makes stay the same.

## Proof

- Old/new differential over generated workbooks: a new generator of tables that spill and formulas
  reading where they spill (`tests/engine/spillReadsGenerator.ts`: every side of a table, its row, the
  other sheet, loops, undone probes), plus the grid-read, kept-read, formula-range and shared-element
  generators: whole results identical.
- Permanent tests: the two rules against plain scans over generated lists, both directions; the
  generator's workbooks answer alike with their sheets in either order; reads reaching a table not
  calculated yet, on its row and below it, answer with the table spilled.
- Full suites, single-sheet census old vs new on all four targets, `yarn bench` old vs new.
