# feat: insert and delete rows and columns from the View's headings (#1099)

Part of #1099 and #1114. The engine rule (`withAxisChange`, `src/core/axisEdit.ts`) moves cells and every reference on every
sheet; the edit tool reaches it through the `insertRows` / `deleteRows` / `insertColumns` / `deleteColumns` ops. A person
in the View has no way to it yet. This PR adds the header menu, as Google Sheets and Excel have it.

## What is added

- Right-click on a row number or a column letter opens a menu: insert rows above / below (columns left / right) and delete.
  When the cell selection covers the clicked row or column, the menu acts on all the selection's rows or columns, as Excel
  inserts as many rows as are selected; otherwise on the one clicked.
- `src/vue/headingTarget.ts` (pure): the rows or columns a right-click names (heading id + selection), and the menu's
  entries, each a `SheetAxisChange`. `src/vue/sheetHeadings.ts` gains `rowFromHeadingId`, the twin of `columnFromHeadingId`.
- `src/vue/useSheetTabs.ts` gains `changeRowsOrColumns`: the chosen change through `withAxisChange`, saved as the tab
  bar's edits are (the same commit, one at a time, editor closed first). The edit history is cleared, as for a tab edit or a pivot change: the workbook's shape changed,
  which no cell step undoes. Column widths, the shown sort and filters are dropped, being kept by column position.
  A change the engine refuses (grid edge, cutting an array formula) is shown with the tab bar's refusal line and nothing is saved.
- `src/vue/HeadingMenu.vue`: the menu, placed and styled as the sheet tab menu; messages in every language file.

## Decisions (recommended options, recorded on #680)

- Delete asks no confirmation, as in Excel and Sheets; references to deleted cells become `#REF!`, as the engine writes them.
- Rows are the stored rows: with a view sort on, the row number clicked is the stored row it shows, and the sort is dropped.

## Proof

- Unit tests of `headingTarget.ts` in both directions (row and column headings, selection covering or not, ids that are no heading).
- `useSheetTabs` tests: the change is saved with references moved; a refused one saves nothing and says why; a second change while one saves is refused.
- Real browser on the demo: right-click a row number and a column letter, insert and delete, formulas re-pointed, no console errors; screenshot kept.
