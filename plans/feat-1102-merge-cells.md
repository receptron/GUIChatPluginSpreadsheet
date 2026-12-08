# Merged cells (#1102)

Part of #680.

## Goal

A sheet can merge blocks of cells, as Excel's Merge & Center does: the block shows as one cell holding
the top-left cell's value, formulas read the other cells of the block as blank, and Download to Excel
writes the merges so Excel opens the file with the same blocks merged.

## Design

### Schema

`SpreadsheetSheet.merges?: string[]`: each an A1 range on the sheet (`"A1:D1"`, no sheet prefix), of at
least two cells. The tool schema documents it beside `data`.

### Rules — `src/core/mergedCells.ts` (pure)

- `readMerges(merges)`: the ranges a sheet's `merges` holds, and a sentence for each one refused: not a
  range, one cell, off Excel's grid, or overlapping an earlier merge (Excel refuses overlapping merges).
- `withMergesApplied(sheet)`: the sheet with only its valid merges, and each covered cell (in a block,
  not its top-left) that held a value emptied, its format and style kept; with the cells it emptied.
  Excel keeps only the top-left value when it merges ("only the upper-left value is kept").
- The tool applies it to every sheet and says in the reply which merges were refused and which covered
  values were dropped. So the stored workbook never has a value under a merge, and every engine path
  (View, reply, export, CSV) reads covered cells as the blanks they are.

### View

- The table is drawn with SheetJS's `!merges`, which writes `rowspan`/`colspan` and leaves covered cells out.
- Column letters are counted from the widest row, a `colspan` included, so a title merged across the
  first row does not hide the letters of the columns under it.
- Sorting and filtering move or hide whole rows, which would cut a block merged across rows; on a sheet
  with such a block the column letters do not sort and no filter buttons are drawn, with a notice saying
  why (Excel refuses to sort a range with merged cells of different sizes).

### Inserted and deleted rows and columns

`withAxisChange` (#1099) moves a sheet's merges with its cells, as Excel does: an insert inside a block
widens it, a delete through it narrows it, and a block left as one cell (or wholly deleted) is dropped.
`shiftedBlock` reuses `axisShift.ts`'s `shiftedSpan`.

### Export

`workbookForExcel` writes each sheet's merges as `!merges`, its range grown to hold them. A test reads
the downloaded bytes back with SheetJS and compares the merge list.

## Decisions (recommended option taken, recorded on #680)

- A covered cell's value is dropped (with a note in the reply), not refused, as Excel drops it.
- A merge overlapping an earlier one is dropped with a note; the earlier one stays.
- No merge or unmerge button in the View in this change: the agent merges through the tool; the View
  draws and exports merges.
- Sorting and filtering are off on a sheet with a block merged across rows, with a notice.
- Inserting or deleting rows or columns moves merges as Excel does; a block left as one cell is dropped.

## Verification

- Unit tests of `readMerges` and `withMergesApplied`, normal and malformed inputs.
- Engine reads a covered cell as blank (a formula reading it, `COUNTA` over the block).
- Generated blocks and row/column changes: the moved block is the bounding box of where its cells land.
- Export read back with SheetJS equals the merge list; generated merge lists round-trip.
- View: the rendered table has the `colspan`/`rowspan` and the column letters; browser check on the demo.
