# Row heights below the cells' padding (part of #1196)

## Problem

The card draws a stored row height as `height` on the row's `<tr>` (`withRowHeights`, `sheetLayoutView.ts`). A table row
grows to fit its cells, and every cell has a vertical padding and a line height (`viewClasses.ts`), so a height below what
those need draws taller than stored. Excel draws a row at its height and cuts the text. Reached from the card: a sheet with
`rows: [{"row": 2, "height": 12}]` draws row 2 at the cells' natural height.

## Rule

- `rowFit(heightPx)` (`src/vue/rowFit.ts`, pure): null when the padding, line and bottom border fit; otherwise the padding
  above and below and the line height that do, the padding giving way first and then the line, never below nothing.
- `rowAttributes(heightPx)`: the row's `style` height as before, and for a short row the class `ss-short-row` with the fit
  as CSS variables. `viewClasses.ts` reads them on the row's cells and row number, and clips their overflow.
- Rows at or above the natural height draw exactly as before.

## Tests

- `tests/vue/test_rowFit.ts`: heights at, above and below the natural one, down to nothing; the attributes both ways; a
  generated sweep over every height Excel allows: a short row's padding, line and border add up to its height, to the pixel.
- `tests/vue/test_sheetLayoutView.ts`: the marked row in the drawn table.
- Browser: the demo with short, natural and tall stored heights, each row's drawn height measured against the stored one.
