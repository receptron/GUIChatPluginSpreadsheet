# Saved filter views and slicers (#1108)

Part of #1114.

## What the workbook stores

Each sheet may carry three optional fields of its own, so the merges with sibling PRs stay small:

- `filterViews`: named views, each `{ "name", "filters": [{ "column": "B", "values": ["West"] }], "sort": { "column": "C", "direction": "descending" } }`.
  `values` are the texts whose rows SHOW, as the card shows them (Excel's autoFilter lists shown values too).
  Row 1 is the header, as the View's filter has always taken it.
  Dates are kept month-first, as the reply and an en-US card show them: a day-first card (ja, en-GB, de, …)
  shows a formula's date day-first, so a filter crosses between the two forms row by row (`src/core/filterTextForms.ts`),
  in the View and at the Excel download. A workbook that sets its own date order (`settings`, #1236) keeps and shows
  its dates in that order, so its texts need no crossing. A later change of that order leaves saved texts as they are
  (the reply names a kept value no row shows) rather than rewriting them.
- `activeFilterView`: the name of the view the card opens with. It is the sheet's active filter: the one the
  Excel download writes as autoFilter, and (in a follow-up, see below) the one whose hidden rows
  SUBTOTAL and AGGREGATE leave out.
- `slicers`: `[{ "column": "B", "title"? }]`, buttons above the sheet that filter that column.

A part that cannot be read is left out and named in the reply; a workbook is never refused for it.

## The View

- A view picker lists the sheet's views; picking one sets the filter and sort exactly as setting them by
  hand would (the existing `FilterState` / `SortState`), so the data and formulas stay untouched.
- "Save view" stores the filter and sort now shown under a name; "Delete view" removes the picked one.
  Both are workbook edits, saved as any edit is.
- Slicers share the filter state with the column filter menus: a click shows only that value, Ctrl/Cmd-click
  adds or takes it away, "clear" shows every value.

## Filtered rows and SUBTOTAL / AGGREGATE

Excel leaves filtered-out rows out of SUBTOTAL with every function number (1–11 and 101–111) and out of
AGGREGATE only with the options that leave hidden rows out (1, 3, 5, 7). The rule lives in its own pure file
(`src/engine/filteredRows.ts`), its spans in the engine's `RowSpan`. #1101's hidden-row plumbing (#1182:
`SheetData.hiddenRows`, `isRowHidden`) landed while this PR was in review. Wiring filtered rows into it runs through
every calculation path (View, reply, downloads) with a second calculation pass, so it is a follow-up PR of its own
rather than part of this one. There the rows are found from a calculation without the filter, so a total that reads
its own column cannot loop. Until then SUBTOTAL and AGGREGATE count the rows a filter hides.

## Excel download

- The active filter (the View's own filter on the shown sheet, `activeFilterView` on the others) is written
  as `<autoFilter>` with a `filterColumn` per filtered column, and its hidden rows as hidden rows, as Excel
  saves a filtered sheet.
- A sheet holding a table the download writes as a table part (#1168) keeps only the filter's hidden rows: each table
  has its own AutoFilter, and Excel lets no sheet AutoFilter meet a table (`filterBesideTables`).
- The sort is not written: Excel sorts by moving rows, and the View's sort is a view only.
- Named views are not written: Excel has no named filter views (Sheets-style filter views have no
  SpreadsheetML equivalent; Excel's "Sheet Views" exist only in co-authored files). Recorded decision.
- Slicers are not written: an Excel slicer needs a table or pivot cache, and tables (#1169) are not on main.

## Agent tool

- create / delete: `filterViews` on a sheet in the tool call.
- apply: `activeFilterView`.
- list: the reply lists each sheet's views and how many data rows each shows, and names unreadable parts.

## Verification

- Applying a saved view shows the same rows as setting the same filter by hand (property over generated sheets).
- The stored JSON round-trips (view → state → view).
- The autoFilter XML is read back by SheetJS.
- Real-browser check of the demo: pick, save, delete a view; a slicer click.
