# Whole references report the grid's size where the shape is observed (#808)

Part of #680. Follows #757 / PR #763.

## Problem

`boundWholeReferences` rewrites `A:A` to `A1:A<data height>` so that readers stay fast on sparse
sheets. Functions that report the reference's shape then see the data's size: `ROWS(A:A)`,
`COLUMNS(1:1)`, `COUNTBLANK(A:A)`, `INDEX(A:A,n)` past the data (`#REF!` instead of a blank),
`OFFSET(A:A,1,0)` (a shifted range instead of `#REF!`).

## Approach

1. A pure rule (`src/engine/gridSizedReading.ts`) tells, from the text around a whole reference,
   whether it is answered from the grid's size alone: the sole argument of ROWS / COLUMNS /
   COUNTBLANK; INDEX's reference where the position along its span is written as a number (not 0);
   OFFSET's reference where the step off its span is written as a number and no new size is given
   (it then lands past the grid, `#REF!`).
2. `boundWholeReferences` writes such a reference out to the whole grid; it takes no part in the
   formula's common size (#763), since it pairs with nothing. Every other whole reference is bounded
   exactly as before.
3. None of these builds cells past the data: ROWS / COLUMNS read bounds, COUNTBLANK reads sparsely,
   INDEX reads one cell, OFFSET answers `#REF!`. A calculated position or step could pick a whole
   line (`INDEX(A:A,0)`), which INDEX and OFFSET would build cell by cell, so those keep the data's
   bound. Reading a whole line back to the data inside INDEX / OFFSET was tried and dropped: once
   rewritten, a whole reference cannot be told from a written `A1:A1048576`, and trimming that one
   broke its pairing with another written full column.

## Verification

- Recorded cases: census2 harness over the `shape` / `areas` / whole-reference goldens, old vs new.
- Old-vs-new differential over generated sparse workbooks and formulas with whole references inside
  ROWS / COLUMNS / INDEX / OFFSET / COUNTBLANK / SUM / SUMPRODUCT; every change explained.
- Permanent test: generator + property (a size or position reference answers as the formula written
  out to the full axis; pairing formulas unchanged), time-bound.
- `yarn bench` before and after.

## Left out

Range chains of whole references (`COLUMNS(A:C:E:G)`), `COUNTIF(A:A,"")`, a calculated INDEX
position or OFFSET step, the size of a line INDEX / OFFSET answers (`ROWS(OFFSET(A:A,0,1))`), and a
whole reference INDIRECT names.
