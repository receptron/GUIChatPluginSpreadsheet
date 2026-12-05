# feat: select a range and read its count, sum, average, min and max (#573)

Part of #557.

## Problem

The card could point at one cell only, the one the mini editor opens. A person checking an agent's totals could not select a range to see what it adds up to. Sheets and Excel show Sum, Average and Count for a selection at the bottom right.

## Change

- `src/vue/selection.ts` (new, pure):
  - `rangeBetween` and `isMultiCell` turn two corner cells into a range.
  - `cellsIn` lists the range's cells that exist in the data.
  - `selectionStats` reads calculated values. It counts the non-empty cells, sums and averages the finite numbers, and finds their min and max with a reduce, not a spread, so a large selection does not overflow the stack. It counts errors separately. A number written as text is not a number.
  - `selectionSummary` writes the status line's items in the View's locale. Sum, average, min and max appear only when there is a number, and the error count only when there is an error.
- `src/vue/useCellSelection.ts` (new): the selection runs from the cell the editor is open on to the shift-clicked cell. Moving the editor, closing it or switching sheets clears it. The values come from a calculation without display formatting, so `$1,234.50` is 1234.5. That calculation is a lazy `computed`, so it runs only while a selection is shown.
- `src/vue/cellHighlights.ts`: `highlightRange` marks the selected cells and the column letters and row numbers the range spans. `clearCellHighlights` clears them with the rest.
- `src/vue/View.vue`:
  - A shift-click while the cell editor is open extends the selection. Its mousedown is prevented so the browser does not also select text.
  - Escape clears the selection.
  - A `role="status"` line under the table shows the summary.
- `src/lang/*`: `selectionLabels` in all eight languages.
- `src/style.css` and `src/vue/viewClasses.ts`: a selected-cell tint in light and dark, and the status line's classes.

## Scope left out

- Dragging to select, and shift+arrow keys.
- Copying the selection (item 4 of #557).

## Tests

- `tests/vue/test_selection.ts` covers:
  - corner order;
  - one cell versus many;
  - ranges past the data and empty data;
  - numbers versus text, logical values, errors, numeric text, NaN and infinity;
  - a selection too large to spread;
  - locale formatting in English, German and Japanese;
  - a text-only selection;
  - a zero sum.
- `tests/vue/test_cellHighlights.ts`: range cells and the spanned headings are marked, cells past the table are skipped, everything is cleared with the other highlights, and a missing container or range does nothing.

## Verified in the real View

The demo was driven in headless Chromium, in light and dark:
- After a click on B2, a shift-click on D4 marks B2:D4 and the B to D and 2 to 4 headings. The editor stays on B2. No text is selected.
- The line reads Count 9, Sum 4,943.5, the average, Min 0.1, Max 3,703.5, Errors 1. This matches the values by hand, with `$1,234.50` read as 1234.5.
- Escape, a plain click and an arrow key each clear the selection. A text-only range shows the count alone.
- There were no console errors.
