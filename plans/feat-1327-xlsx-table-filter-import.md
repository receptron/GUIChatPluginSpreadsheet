# feat: opening an .xlsx reads an Excel table's own filter as the sheet's active filter view (#1327)

Part of #1114. Follow-up of #1321 (PR #1326), whose rule this reuses unchanged.

## What the file holds

- An Excel table's own filter is the `<autoFilter>` of its table part (`xl/tables/tableN.xml`), found through the
  worksheet's relationships, with the same `<filterColumn colId>` / `<filters>` markup as a sheet's AutoFilter;
  `colId` counts from the table's first column. Its range is the table's header and data rows (no totals row).
- Each row the filter hides is `<row hidden="1">` in the worksheet, as for a sheet's AutoFilter.
- Excel lets no sheet AutoFilter meet a table, but a sheet may hold its own AutoFilter beside tables, and several
  tables, each with its own filter.

## The rule

1. A sheet's filters are its own AutoFilter and the filters of the tables its relationships name. A table filter
   is read with the same reader as a sheet's (`xlsxAutoFilterMarkup.ts`): value lists only, range from row 1.
2. A sheet opens with one filter view. So a table's filter is read only when it is the sheet's one filter: no
   AutoFilter of the sheet's own and no other filtered table. Otherwise the sheet's own AutoFilter is read as before
   and every table filter on that sheet is reported as not read ("the sheet holds another filter").
3. A table filter read becomes the active view by #1321's rule (`xlsxAutoFilterRows.ts`, `withAutoFilter`): the view
   keeps the texts of the rows the file shows plus the listed values, so it hides only rows the file hides; one that
   would hide a row below the filter's range is not read. The range ends at the table's last data row, so the view
   stays within the table's rows (it starts at row 1, its header).
4. The view is named after the table.

## Reply

The table filters read (table, sheet, view) and those not read with the reason, beside the sentences for sheet
AutoFilters.

## Tests

- Pure tests of the per-sheet choice (one table, a sheet AutoFilter beside a table, two tables, a custom filter, a
  table part missing).
- `test_xlsxExcelSaved.ts` opens each workbook through the AutoFilter import and calculates with the rows each
  sheet's filter hides (`filteredEngineSheetsOf`), as a call that opens the file does. Excel's cached values are
  the ground truth: the `Functions Filters` cells under Table16 leave `KNOWN_DIFFERENCES`.
- A generated-input property: random sheets with one filtered table open showing the rows the file shows.

## Custom filters: a costed no

`filters!B8, B10` sit under Table4's `customFilter greaterThan 20`. A filter view holds, per column, the texts whose
rows show; it has no condition. Two ways were weighed:

- Freeze the condition as the texts of the rows the file shows. The file opens right, but the view then is a value
  list: a value typed later (30) would be hidden where Excel's `> 20` keeps it, and the download would write a value
  list in place of the condition. That changes what the filter means, so it is not done.
- Give a view a condition (operator and value, `and`/`or` of two, Excel's number-versus-text comparison and
  wildcards). That touches the schema the model writes, `filterViewRows.ts`, the editor, column shifts, the
  download's `<customFilters>` and the reply notes: not a small extension.

So Table4 stays reported as not read, its rows stay hidden by hand, and the two cells stay listed. Follow-up issue
filed for conditions in filter views.

## Left out

- Custom, top 10, colour, icon, dynamic and date-group filters of tables (as for sheets).
- A sheet with more than one filter (two filtered tables, or a table filter beside a sheet AutoFilter).
- The download writes a view on a sheet with a table as rows hidden by hand (`filterBesideTables`), not into the
  table part's `<autoFilter>`; unchanged here.
- `SYSTEM_PROMPT` stays as it is (#1274).
