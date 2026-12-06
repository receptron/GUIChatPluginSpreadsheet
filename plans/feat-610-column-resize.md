# feat: resize a column by dragging its letter's edge (#610)

Part of #557 (item 7).

## Problem

A long text column pushed the rest of the table off the card, and nothing let a person narrow it or widen another, as Excel and Sheets do by dragging a column's edge.

## Change

- `src/vue/columnWidths.ts` (new, pure):
  - Until the first drag, the table sizes columns to their content, as before.
  - When a drag begins, `widthsAtDragStart` takes every column's width as measured on screen. These become both the widths and the natural widths.
  - `withWidth` sets one column, kept between a narrowest and a widest width. A column measured wider than the widest (a long paragraph) may stay as wide, so a drag starts where the column is rather than snapping. A measurement that is not a number becomes the default width.
  - `withNaturalWidth` gives one column its measured width back. Once every column is back, it answers null and the table sizes to content again.
  - `widthOf` falls back to a default width for a column that appeared after the measurement, such as one an edit added.
  - `withColumnWidths` writes a `<colgroup>` and lays the table out fixed at the widths' sum. A column can then be narrower than its text, which is cut with an ellipsis.
  - `withResizeHandles` puts a drag handle at the right edge of every column letter, after any filter button or sort mark.
- `src/vue/useColumnResize.ts` (new): the drag (mouse down on a handle, move, up), the double-click that resets a column, and the widths kept per sheet. A drag keeps resizing the sheet it began on, even if another sheet is shown before the button is released. The click that ends a drag over a letter does not sort the column.
- `src/vue/sheetHeadings.ts`: `columnIndexFromAttribute`, shared by the filter button and the resize handle. It replaces `filterColumnOf`.
- `src/vue/View.vue`: renders the handles and widths. Another workbook forgets the widths; a sheet switch keeps each sheet's widths for this card.
- `src/vue/viewClasses.ts`: the handle (accent on hover), the fixed layout and the ellipsis.

The widths are a view setting: they are not saved into the workbook, and a download is unaffected.

## Scope left out

- Resizing from the keyboard; the handle is a pointer control, hidden from screen readers.
- Touch drags; the handle listens to mouse events.
- Row heights.
- A cut cell shows its full text in the cell editor, not on hover.

## Tests

`tests/vue/test_columnWidths.ts` covers:
- clamping, rounding, and non-numbers;
- taking the measured widths, and keeping widths already set;
- setting one column without touching the others or the given state;
- the default for a column with no width;
- going back to natural, null once all are natural, and a column with no natural width;
- the column group, the table's sum and the fixed class, with the rest of the table unchanged;
- handles after the sort mark and filter button, the corner and row numbers untouched, and markup without letters.

`tests/vue/test_sheetHeadings.ts` covers the attribute reader, both well formed and malformed.

## Verified in the real View

The demo was driven in headless Chromium, in light and dark:
- A drag with no movement left every width as it was, while the table switched to the fixed layout.
- Narrowing B by a drag cut its long text with an ellipsis, and widening C widened it.
- A drag past the narrowest width stopped there.
- A column of a long paragraph, measured wider than the widest a drag allows, narrowed by exactly the drag rather than snapping to the widest.
- No drag sorted a column.
- A double-click gave A its width back; double-clicking all three returned the table to content sizing.
- Sheet T sized to its content; back on S, its widths were kept.
- A drag begun on S, with T shown from the keyboard before the release, resized S only and left T's widths alone.
- Sorting, filtering and opening the editor on B2 still worked with the widths set.
- There were no console errors.
