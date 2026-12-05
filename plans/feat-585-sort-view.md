# feat: sort the shown rows by a column, as a view only (#585)

Part of #557 (item 6, the sort half; a filter is left for later).

## Problem

The card showed rows only in stored order. To see an agent's largest totals or spot an outlier, a person read the whole column or downloaded the workbook.

## Change

- `src/vue/sortView.ts` (new, pure):
  - `nextSort` cycles a column through ascending, descending and stored order.
  - `sortedRowOrder` orders the data rows by calculated value, leaving the header row first. It follows Excel's order: numbers, text, logical values, errors, reversed for descending. Empty cells go last either way. Text is compared ignoring case, with the numbers in it in numeric order. Ties keep their stored order.
  - `withRowOrder` reorders the rendered rows only. Each cell keeps its id and row number, so clicks, highlights and the editor still reach the same cell.
  - `withSortMark` marks the sorted column's letter with a class and `aria-sort`.
- `src/vue/sheetHeadings.ts`: `columnFromHeadingId` reads a column letter's id.
- `src/vue/View.vue`:
  - A click on a column letter sorts.
  - A notice above the table says the view is sorted and the data unchanged, with a button back to stored order.
  - Switching sheets restores the stored order.
  - The table, the numeric marks and the highlights are drawn from the sorted view.
- `src/lang/*`: `sortedNotice` and `showStoredOrder` in all eight languages.
- `src/vue/viewClasses.ts`: the column letters are clickable, the sorted one shows ▲ or ▼, and the notice's classes.

## Scope left out

- A filter.
- While sorted, a few things still follow stored addresses:
  - Arrow keys in the cell editor move to the stored neighbour.
  - Find steps through matches in stored reading order.
  - A shift-click selects the stored rectangle, whose cells are highlighted where they are shown.

## Tests

- `tests/vue/test_sortView.ts` covers:
  - the cycle;
  - kind order in both directions, with empty cells last;
  - ties and short rows;
  - case and numbers in text;
  - header-only and empty sheets;
  - reordering with ids and row numbers kept, rows left out of the order, and invalid rows in it;
  - input with no table body;
  - the sort mark;
  - heading ids, both well formed and malformed.
- A generated property, with the seed printed: every data row is shown once, kinds come in order with empty cells last, and the rendered rows follow the order.

## Verified in the real View

The demo was driven in headless Chromium, in light and dark:
- Sorting by C, D, A and B gave the orders worked out by hand. `$1,234.50` sorted as 1234.5, `#DIV/0!` came after the numbers, "apple" came before "Date", and the empty cell came last.
- The letter showed ▲ or ▼ with `aria-sort`, under the notice.
- A click on D3 in the sorted view opened the editor on D3.
- The button and a sheet switch restored the stored order.
- There were no console errors.
