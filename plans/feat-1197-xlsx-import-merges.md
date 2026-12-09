# Opening an .xlsx reads its merged cells (#1197, part one)

## Goal

Opening an .xlsx (#1134) keeps the file's merged cells as the sheet's `merges` (#1174), so a workbook
downloaded with Download to Excel and opened again keeps them. Until now the reply listed merged cells as
"not kept from the file". The sheet layout (column widths, row heights, hidden rows and columns, frozen
panes) follows in a second PR once #1182 has merged.

## Reading rule (pure, `src/core/xlsxMerges.ts`)

SheetJS reads `<mergeCells>` into the worksheet's `!merges` as `{ s: { r, c }, e: { r, c } }` ranges.
`importedMerges(stored, rowLimit)` turns them into A1 ranges:

- not a list → no merges; an entry that is not a range of non-negative whole row and column numbers is
  skipped (a malformed file);
- ends given in either order are read as the block they span;
- a one-cell range and a range off Excel's grid are skipped, as the sheet's `merges` refuses them;
- a block starting below the rows a cut sheet loaded is skipped: its cells were left out;
- overlapping blocks are kept as written, and the existing `withWorkbookMerges` refuses the later one with
  its sentence, as for merges given in a call.

## Covered cells

The open path already applies `withWorkbookMerges` after the import: a covered cell holding a value has it
dropped and the reply names it (#1174's rule). Nothing new is needed there.

## Reply

`merged cells` leaves the list of features the import drops (`xlsxDropped.ts`).

## Tests

- `tests/core/test_xlsxMerges.ts`: the rule both ways — ranges, reversed ends, malformed entries, one-cell,
  off-grid, cut rows, non-list input.
- Round trip (`tests/core/test_xlsxRoundTrip.ts`): generated sheets with generated non-overlapping merges,
  downloaded and opened again, come back with the same `merges` and no covered value dropped.
- The opening test: the budget file's merge is kept, and is no longer named as left behind.
- The Excel-saved workbooks sweep goes through the same merges step the open path uses, and the ironcalc
  workbooks show no newly disagreeing cell.
