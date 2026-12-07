# Keep range reads for the rest of a calculation (#1068, part of #676)

## Problem

Formulas that read the same range (`SUM(W!A:A)` on every row) each visit every cell of it again, so
the `wholeColumns` bench grows with the square of the rows. The profile puts the time in
`areaValues` / `cellReading` / `areaCellsInGrid` (one list per row, one place object per cell), in
`getSparseRangeValues` (`isAreaInGrid`, `sparseCellsOf`), and in `sheetExtent`, which measures the
longest row of the whole sheet on every whole-column reference.

## Rule

A read of a range changes nothing when it calculates nothing: no read is traced for loops, no table
still to be calculated could spill into the range (`spillsPendingReaching` at its far corner), and every
formula in the range is answered. After such a read, the range's cells change only when

- an undone probe takes answers back (the journal's undone count moves), or
- a table spills into the sheet (its count of spilled cells moves).

So a read made under those conditions is stamped with both counts and reused while the stamp stands.
The rule lives in `src/engine/keptReadStamp.ts` (pure, tested both ways).

## Change

- `keptRangeReads.ts`: a keeper per kind of read, keyed by range text and read kind; a hit hands out a
  copy, so no caller can change the kept read.
- `rangeReading.ts`: `collectRangeValues` (every numeric / raw / blank-keeping / filled / criteria /
  grid read) and `getSparseRangeValues` read through it. `ensureSpillsCovering` still runs first.
- `OpenSheet.spilledCellCount` for the stamp.
- `sheetSpills.ts`: the longest row is measured again only when the same stamp moves.

## Proof

- Old/new differential over generated workbooks (repeated reads of the same ranges, spills, formulas
  inside the ranges read, loops, empty text, cross-sheet and whole columns): whole results identical.
- Permanent test: repeating a reading formula on a sheet nothing reads changes no answer.
- Full suites, single-sheet census old vs new on all four targets, `yarn bench wholeColumns` old vs new.
