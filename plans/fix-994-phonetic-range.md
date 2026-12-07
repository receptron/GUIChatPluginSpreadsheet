# fix: PHONETIC of a range joins the cells' readings (#994)

Part of #680 (census refresh row 12).

## Defect

PHONETIC read only the top-left cell of a range. Excel 365 (recorded on Mac ja-JP) joins the cells:
`PHONETIC(A1:A2)` with A1 `a` and A2 `b` is `ab`; the engine answered `a`.

## Rule

Each cell reads as a single cell does (recorded): a text cell answers its text, since no reading is kept; a
number, a logical, an error or a blank answers "". The readings of a one-area range are joined in reading
order, row by row. A cell the engine refused (#ERROR!) is answered as before for a single cell.

## Change

- `phoneticReading.ts` (pure): the joined reading of a list of cells.
- byte-text.ts: PHONETIC reads a one-area range's filled cells in reading order (the engine's existing
  `getFilledRangeValues`, which skips blank cells, so a range of any size is read without listing its blanks)
  through it; a single cell is read as before.

Decided (no recording): the order across a several-column range is row by row, as every other reading of a
range in the engine; a union keeps reading its first area's top-left cell, as before.

## Proof

- Census old vs new over every golden calling PHONETIC, all four targets.
- Old-vs-new differential over generated sheets and references: every changed answer is a several-cell area,
  now the joined reading, which starts with the old answer.
- Permanent tests with a generated property (seed printed).
