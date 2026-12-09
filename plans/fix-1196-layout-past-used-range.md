# Layout past the used range in the Excel download (part of #1196)

## Problem

The Excel download writes a sheet's `columns` and `rows` as SheetJS's `!cols` and `!rows` only for the columns and rows
inside the worksheet's used range (`layoutEntries` in `excelDownload.ts` cuts them at the end of `!ref`). A column hidden or
sized to the right of the last value, or a row hidden or sized below it, is lost from the file, and so from Excel and from
opening the file again. `tests/vue/test_xlsxSheetLayout.ts` pinned this: a hidden column Q and a hidden row 40 past the data
did not come back.

## Rule

- `columnInfos(spans)` / `rowInfos(spans)` (`xlsxSheetLayout.ts`, pure) give an entry for every index a span covers, wherever
  it lies, and leave the others as holes; a span that sets nothing Excel stores (shown, no size) writes none. They walk the
  spans, not every index below a count.
- SheetJS writes `<col>` for each entry and, after the used range, a cell-less `<row>` for each row entry.
- Rows one by one would make a span such as "every row below the table hidden" write every row of the sheet. So
  `xlsxDefaultRow.ts` (pure) writes the longest span as the sheet's default row (`<sheetFormatPr>`: `zeroHeight` for hidden,
  `defaultRowHeight` with `customHeight` for a height) when writing every other row explicitly takes fewer `<row>`s than
  writing the span's rows. Rows outside the span then get their own `<row>`, with the ordinary height when the default is
  sized, so they keep showing as before. Rows inside the span get no entry; a `<row>` the worksheet writes there for its cells
  is marked `hidden` in the XML when the default row is hidden, since Excel applies `zeroHeight` only to rows the file leaves out.
- Columns stay one `<col>` per column: the sheet's columns are few enough.

## Cost accepted

- SheetJS does not read `<sheetFormatPr>`, so opening such a file here again (or Excel's own file using the same form) does
  not bring the default row's rows back as hidden or sized. Before this change they were not written at all.
- The worst case still writes up to half the sheet's rows one by one (two long spans of different kinds).

## Tests

- `tests/vue/test_xlsxSheetLayout.ts`: entries past any count, holes kept, empty layout; the download read back keeps the
  hidden column and row past the used range, and opening it again (`workbookImport`) hides them.
- Generated: spans from `readSheetLayout` over random entries; every index a span covers has the entry its span gives, every
  other index is a hole, and the part below the old count equals the old function's answer (old-vs-new differential run
  once in the scratchpad, property kept as the permanent test).
- `tests/vue/test_xlsxDefaultRow.ts`: which span becomes the default, rows outside it, the XML both ways; generated: every
  row near a span's ends, the used range's end and the sheet's end shows as the layout lays it out, read the way Excel reads
  a `<row>` or the default row, and never more rows are written than one by one.
- External check: the downloads read back by LibreOffice (headless, converted to flat ODS) show each row hidden/shown and
  at the height the layout sets, down to the sheet's last row.
