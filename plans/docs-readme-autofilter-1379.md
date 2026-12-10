# docs: README filter and slicer passages after custom filters and slicer export (#1379)

Part of #1114.

## Problem

The README predates #1347 (custom filters read and written) and #1372 (table slicers written):

- Open an Excel file → AutoFilter lists custom filters as not read.
- Download to Excel → Filters says the AutoFilter holds only value lists and that slicers are not written.
- Filter views and slicers says slicers stay on the card.

## Change

Docs only, README.md:

1. AutoFilter (open): custom filters are read as the column's condition, naming the operators `src/core/xlsxCustomFilters.ts` reads and the and/or join; the not-read list keeps top 10, colour, icon, dynamic, date, `extLst` filters and custom filters with more than two tests or another operator (`src/core/xlsxAutoFilterMarkup.ts`, `xlsxAutoFilterNote.ts`).
2. Filters (download): a condition is written as `<customFilters>` (`src/vue/xlsxAutoFilter.ts`); slicers are no longer listed as unwritten. A new Slicers bullet states the rule of `src/core/slicerExport.ts`.
3. Filter views and slicers, last bullet: the download writes slicers on tables with the header on row 1; others stay on the card.

Checked #1351, #1352, #1360 and #1374 for other stale statements on custom filters, conditions or slicers: none found beyond these.
