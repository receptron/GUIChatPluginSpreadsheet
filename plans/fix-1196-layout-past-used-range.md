# Layout past the used range in the Excel download (part of #1196)

## Problem

The Excel download writes a sheet's `columns` and `rows` as SheetJS's `!cols` and `!rows` only for the columns and rows
inside the worksheet's used range (`layoutEntries` in `excelDownload.ts` cuts them at the end of `!ref`). A column hidden or
sized to the right of the last value, or a row hidden or sized below it, is lost from the file, and so from Excel and from
opening the file again. `tests/vue/test_xlsxSheetLayout.ts` pinned this: a hidden column Q and a hidden row 40 past the data
did not come back.

## Rule

- `columnInfos(spans)` / `rowInfos(spans)` (`xlsxSheetLayout.ts`, pure) give an entry for every index any span covers,
  wherever it lies, and leave the others as holes. They walk the spans, not every index below a count, so a span to the
  sheet's last row costs the indexes it covers and nothing per index it does not.
- SheetJS writes `<col>` for each entry and, after the used range, a cell-less `<row>` for each row entry, so nothing else
  changes in the writer.
- Inside the used range the entries are the ones written before.

## Cost accepted

A span hidden or sized to the sheet's end writes one `<row>` or `<col>` per index, as SheetJS has no span form for rows. The
file grows with the rows covered; Excel's own form for "hide every row below" (`zeroHeight`) is not read back by SheetJS, so it
would lose the rows on opening the file here again.

## Tests

- `tests/vue/test_xlsxSheetLayout.ts`: entries past any count, holes kept, empty layout; the download read back keeps the
  hidden column and row past the used range, and opening it again (`workbookImport`) hides them.
- Generated: spans from `readSheetLayout` over random entries; every index a span covers has the entry its span gives, every
  other index is a hole, and the part below the old count equals the old function's answer (old-vs-new differential run
  once in the scratchpad, property kept as the permanent test).
