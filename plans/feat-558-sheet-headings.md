# feat: column letters and row numbers in the View (#558)

Part of #557, the View improvements for a person reviewing an agent's workbook.

## Problem

The reply, `explain` and the error note name cells by address (`Sales!E2 = #DIV/0! (=…)`), but the card showed only the sheet's cells. To find E2 a person counted columns and rows. Google Sheets and Excel show `A B C …` above and `1 2 3 …` beside every sheet.

## Change

- `src/vue/sheetHeadings.ts` (new, pure):
  - `withHeadings(html)` takes the table SheetJS renders. It adds a `<thead>` row of column letters and a row number at the start of every row.
  - The letters and numbers are read from the address SheetJS writes into each cell's id (`spreadsheet-table-B4`).
  - Anything that is not a table with rows is returned unchanged.
  - `cellAddressFromId` and `cellIdOf` convert between an id and a cell's row and column.
- `src/vue/useRenderedTable.ts`: the rendered table goes through `withHeadings`.
- `src/vue/View.vue`: a click finds its cell by the address in its id, not by `cellIndex`/`rowIndex`. Those positions move by one once headings sit around the cells. A click on a heading opens nothing.
- `src/vue/cellHighlights.ts`: the editing and referenced highlights find cells by id for the same reason. The editing cell's column letter and row number are marked too, as in Sheets.
- `src/vue/viewClasses.ts`:
  - The letters stay at the top, the row numbers at the left, and the corner in both, each opaque so cells scroll under it.
  - The sheet's first row keeps its sticky header look below the letters.

## Tests

- `tests/vue/test_sheetHeadings.ts`:
  - real SheetJS output;
  - escaped text and empty rows kept as SheetJS wrote them;
  - columns past Z;
  - inputs that are not a table;
  - malformed ids;
  - a generated property, with the seed printed: every cell's id names its own position among the rows and cells. This is what makes the id-based lookup equal to the position-based one it replaces.
- `tests/vue/test_cellHighlights.ts`: rewritten for the id-based lookup, covering the heading marks and clearing every highlight while leaving other classes alone.

## Verified in the real View

The demo was driven in headless Chromium, in light and dark appearance:
- Clicking E2 opens the editor on E2, with B2:D2 highlighted and E and 2 marked.
- A heading click changes nothing.
- ArrowDown moves the editor and the marks to E3.
- In a tall, wide sheet scrolled down and right, the letters, the row numbers and the sheet's first row stay in view.
- There were no console errors.
