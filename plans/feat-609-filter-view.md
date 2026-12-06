# feat: filter the shown rows by column value, as a view only (#609)

Part of #557 (item 6, the filter half; the sort half merged in #602).

## Problem

A reviewer of an agent's table often wants only some rows: one region, one status, the rows holding an error. The card showed every row.

## Change

- `src/vue/filterView.ts` (new, pure):
  - `FilterState` maps a column to the texts, as the card shows them, whose rows are hidden.
  - `withColumnFilter` sets or removes one column's filter.
  - `columnValues` lists a column's distinct texts in the order the view-only sort shows them, with the empty text last.
  - `hiddenRowsOf` names the data rows any filter hides. The header row always shows.
  - `withoutRows` drops hidden rows from the rendered table by their row number's id, so it works after a sort.
  - `withFilterButtons` puts a filter button in each column letter and marks filtered ones.
  - `withHiddenRowsEmpty` blanks hidden rows for the selection's figures.
- `src/vue/filterChoices.ts` (new, pure): the menu's list narrowed by a search and cut at a limit, ticking a value, and "select all". As in Excel, "select all" acts on the listed values only.
- `src/vue/FilterMenu.vue` (new): the menu as a panel above the table. It has a search box (focused on open), select all, a checkbox per value, "(Blanks)" for the empty text, a note when the list is cut, and Done. Esc closes it. Changes apply as they are ticked.
- `src/vue/View.vue`:
  - A filter button opens and closes its column's menu; a click elsewhere on the letter still sorts.
  - A notice says the view is filtered and how many of the data rows show, with a button to show all rows.
  - Switching sheets or showing another workbook clears the filters. Another workbook now also clears the sort, which it did not before when the sheet index stayed 0.
- `src/vue/useFind.ts`, `src/vue/useCellSelection.ts`, `src/vue/copyRange.ts`: hidden rows are left out of find matches, the status line's figures and a copy, as Excel does for rows a filter hides. A sum therefore never includes rows the person cannot see.
- `src/vue/viewClasses.ts`: the button at the right of each letter (a funnel in the accent when filtered) and the menu's classes.
- `src/lang/*`: the menu's and notice's text in all eight languages.

## Scope left out

- Arrow keys in the cell editor still move to the stored neighbour, which may be a hidden row (as with the sort).
- A filter on a text no row holds any more (after an edit) stays until "Show all rows". The notice still says the view is filtered.
- Filters by condition (greater than, contains) and by colour.

## Tests

- `tests/vue/test_filterView.ts` covers:
  - setting, replacing and removing a filter without changing the state it was given;
  - value order, the empty text last, short rows, and header-only and empty sheets;
  - hiding by one or several columns, empty and short cells, texts no row holds, and the header never hidden;
  - dropping rows sorted and unsorted, and input with no body;
  - button marks, the label escaped, and a sorted letter kept;
  - the button attribute, both well formed and malformed;
  - a generated property, with the seed printed: the header and exactly the rows every filter keeps show, sorted or not.
- `tests/vue/test_filterChoices.ts`: search, the cut and its count, toggling, select-all state, and select all acting on listed values only.
- `tests/vue/test_copyRange.ts`: a copy leaves out hidden rows.

## Verified in the real View

The demo was driven in headless Chromium, in light and dark:
- Hiding a value hid its rows. The row numbers kept their stored numbers, and the notice gave the counts.
- The search narrowed the list, and select all on it hid and showed only the matches.
- Esc closed the menu, and filtered columns were marked.
- A descending sort with filters showed the kept rows in sorted order.
- A click opened the editor on the right cell.
- A shift-click range over a hidden row counted, summed and copied only the shown rows.
- Find skipped hidden rows.
- "Show all rows" and a sheet switch cleared the filters.
- There were no console errors.
