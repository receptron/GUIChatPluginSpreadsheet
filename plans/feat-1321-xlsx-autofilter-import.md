# feat: opening an .xlsx reads the sheet's AutoFilter back as the active filter view (#1321)

Part of #1114. Follow-up of #1108 / PR #1191, whose Excel download writes a sheet's active filter view as an
AutoFilter.

## What the file holds

- A worksheet's own `<autoFilter ref="A1:D20">` (a direct child of `<worksheet>`; the `<autoFilter>` of a custom
  sheet view inside `<customSheetViews>` is not the sheet's filter), with a `<filterColumn colId="n">` per filtered
  column, `colId` counted from the range's first column.
- A value filter is `<filters>` listing `<filter val="…"/>`, plus `blank="1"` when blanks show. Excel matches a
  value against the text a cell shows, ignoring case.
- Every other kind (`customFilters`, `top10`, `colorFilter`, `iconFilter`, `dynamicFilter`, `dateGroupItem`, a filter
  kept in `extLst`) is not read.
- Each row the filter hides is `<row hidden="1">`, which SheetJS reads, and `xlsxHiddenAxes.ts` turns into `rows`
  entries hidden by hand.
- An Excel table's own filter lives in its table part (`xl/tables/tableN.xml`), not in the sheet.

## The rule (pure: `xlsxAutoFilterMarkup.ts` reads, `xlsxAutoFilterRows.ts` decides, `xlsxAutoFilterImport.ts` applies)

1. Read the sheet-level `<autoFilter>` through `worksheetParts` and the shared scanner (`xmlElements.ts`,
   `xmlLexical.ts`): its range and, for each column, the value list, or "not read" with the reason.
2. The range must start at row 1: a view here takes row 1 as its header. A view filters every row, so a filter
   whose view would hide a row below its range (one Excel's filter leaves alone) is not read either.
3. The view's kept texts for a column are the texts the card shows in the rows the file shows, plus every text of
   the column that equals a listed value ignoring case. Matching against the card's own texts keeps the view in the
   form a saved filter uses (month-first dates), whatever form the file wrote.
4. A row the file shows has every one of its texts kept, so the view never hides it: the view hides only rows the
   file hides. Those rows leave the rows hidden by hand; the rows the file hides that the view keeps stay hidden by
   hand. The sheet opens showing exactly the rows the file shows.
5. The view is named `AutoFilter` and made the sheet's `activeFilterView`; `readSheetViews` must accept it, else it
   is not read.

The card's texts come from `calculatedShownTexts` with no custom functions (an opened workbook defines none),
calculated only for a sheet with a filter that can be read.

## Reply

One sentence for the sheets whose AutoFilter opens as the active view, one naming the sheets whose AutoFilter was
not read with the reason, and one naming the Excel tables whose own filter was not read. In each case the rows stay
hidden as the file has them.

## Tests

- Pure tests of the reader and the rule, both directions (malformed markup, missing parts, out-of-range columns).
- End to end, `openedWorkbook` on IronCalc's `tables.xlsx` (`fixtures/xlsx`; table filters reported, rows kept hidden) and on
  Formulon's Excel-saved `auto_filter_kinds.xlsx` (one AutoFilter of each kind; every sheet opens showing the rows
  the file shows; the value-list sheets open with the view, the others are reported).
- Round trip: a sheet with an active view, written by the Excel download and opened again, has the same view and no
  row hidden by hand.
- A generated-input property: for random sheets, filters and hidden rows, the opened sheet shows the rows the file
  shows.

## Left out

- Custom, top 10, colour, icon, dynamic and date-group filters (no counterpart in a view).
- Excel tables' own filters (tables are read in #1310). The SUBTOTALs over filtered rows that
  `test_xlsxExcelSaved.ts` lists as differing from Excel in `tables.xlsx` sit under two table filters (one custom,
  one value list), so they stay listed until a table's own filter is read.
- A filter range below row 1.
- `SYSTEM_PROMPT` stays as it is (#1274); the sentence goes on #1274.
