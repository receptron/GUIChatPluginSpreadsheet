# fix: a circular reference shows #REF! and the reply names its loop (#467)

## Decision

The user chose Google Sheets' reading: every cell on a circular reference shows `#REF!`, and
`presentSpreadsheet`'s reply names the cells of each loop. Cells that read a loop cell take its
error as they take any error.

## Today

`calculator.ts` `resolveFormulaCell` notices a cell read while it is being calculated, records a
`circular` error, and answers 0 for that read. The loop's other cells calculate from that 0, so
the numbers depend on which cell the walk reached first, and nothing in the reply says so.

## Approach

1. **Record what each formula cell reads.** Every read of a formula cell through a cell reader
   (single cells, ranges, INDIRECT and OFFSET, other sheets) adds an edge from the formula cell
   being calculated to the cell read. The calculation of spill candidates before a read is not a
   read and adds no edge, so the cases `test_spill.ts` pins stay free of loops.
2. **Find the loops** — `src/engine/circularLoops.ts`, pure: the strongly connected components of
   that graph with more than one cell, or one cell reading itself. A cell on a cycle is in one;
   a cell only reading a loop is not.
3. **Calculate again when there are loops**, with every loop cell answering `#REF!` without being
   evaluated (one `circular` error each). Readers then take the error. With no loop, the first
   calculation is the answer, untouched.
4. `CalculatedSheet.circularLoops` lists the loops, only when there are any.
5. **Reply** (`calculationErrors.ts`): one sentence naming each loop's cells, after the error
   sentence; nothing when there is none, so a reply without loops is byte-identical.

## Scope

- In: loops within a sheet, across sheets, a cell reading itself (`=A1+1`), a range holding its own
  cell (`=SUM(A1:A3)` in A1), loops through INDIRECT or OFFSET (they read through the same reader).
- explain / dependents / goal seek: they calculate through the same engine, so a loop cell is
  `#REF!` there too; goal seek on it finds no number.
- Out: a loop through a spilled cell (a formula reading a cell its own table spills into); today it
  is not detected either, since a read does not wait for a table being calculated.

## Verification

- Unit tests of `circularLoops` (cycles, self-loops, a cell reading a loop, a cross edge into a
  finished part of a cycle).
- Engine tests for each case in scope.
- Generated property: random reference graphs as formulas (`=A1+B2`, `=SUM(..)`); a cell is `#REF!`
  exactly when it lies on a cycle of the graph or reaches one, checked against an independent
  reachability computation.
- Differential against main over generated workbooks without loops: identical results.
- The real app driven once with a looping workbook.
