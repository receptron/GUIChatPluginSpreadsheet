# fix #1785: a stored row height bounds the row's drawn height

## Rule

A row with a stored height (`rows[].height`) is drawn at that height, whatever its cells hold; content that does not fit is cut, as Excel cuts it.

## Why it broke

`rowFit.ts` sized a row for one line of the default line height and the 1px grid line, and `overflow:hidden` on the cells was expected to cut the rest. A table cell grows to its content's height whatever its `overflow` is, so everything that makes a cell's content taller grew the row:

- wrapped text (`wrap: true`) and justified text, which wraps;
- a line break in a value;
- a `thick` or `double` (3px) top or bottom border, or any top border, beyond the 1px reserved;
- vertical text (`rotate` 90, 180 or 255): a writing mode makes `line-height` a width, and the cell's inline padding (12px each side) lands on its top and bottom.

## Fix, at the layer that owns row height

- `src/vue/rowBound.ts` (pure): `withBoundedCells` puts each cell's content of a row at a stored height in a `div.ss-row-bound`; `cellBorderYPx` is what a cell's top and bottom lines take; `cellRoomPx` is the height its content keeps to: what the row leaves inside its padding (`rowInnerPx`, which a short row's 20px line room cap does not cut) less what its top and bottom lines take, never below 0.
- `cellSpans.CELL` reads a cell's attributes (any HTML attribute name, as SheetJS writes `xml:space`) to each closing quote: SheetJS writes a line break in `data-v` as a raw `<br/>`, and the old `<td([^>]*)>` cut such a cell's tag in two (bounding every cell made that visible: the block was written into the attribute). Read by the old pattern, such a cell had no id, so turned or struck text with a line break was left unturned and unstruck; it now is.
- `sheetLayoutView.withRowHeights` routes every row with a stored height through `withBoundedCells`.
- `cellStyleCss` writes `--ss-cell-border-top` / `--ss-cell-border-bottom` for the cell's own top and bottom lines (`borderEdgeDeclarations`; widths from `BORDER_WIDTH_PX` in rowBound.ts, so the drawn and counted widths cannot drift).
- `viewClasses.ts` bounds the block with `max-height: max(0px, row-inner - border-top - border-bottom)`, the bottom defaulting to the 1px grid line and to none in the last row, which draws none (the CSS form of `cellRoomPx`) and `overflow:hidden`, keeps the ellipsis of a resized table, and gives cells in a stored row physical top and bottom padding, so vertical text takes the row's padding rather than its inline padding.

- Turned text (an angle drawn by `transform`, turnedCells.ts) is drawn past its layout box, so its block does not clip (the cell's own `overflow:hidden` cuts it at the cell), and the block passes the cell's text decoration on to the turned inline block, which inherits its lines from its parent.

- Cut content keeps the end its cell's own `valign` names (bottom: the last lines, as Excel; middle: the middle; top: the first): `cellStyleCss` writes `--ss-cell-cut` (`keptEdgeDeclarations` in rowBound.ts) and the block aligns its content with `align-content: unsafe`. A cell without a `valign` keeps its first lines.

Left as they were, on purpose:

- a cell merged down over rows (`rowspan` > 1): its room is the rows' together, and not every one of them need have a height;
- a SPARKLINE chart cell: it already fits a short row itself;
- rows without a stored height: they still grow to their cells;
- vertical text taller than its row keeps its start whatever its `valign` (#1796);
- a row shorter than a cell's own top and bottom lines (under 6px with two 3px lines) still draws the lines.

## Tests

- `tests/vue/test_rowBound.ts`: border widths for every line pair, the room for normal, short and too-short rows, a seeded generated check that lines + padding + room never pass the height, and the wrapping (bounded cells; empty, sparkline, `rowspan` > 1 left alone; a span read from attributes, not text).
- `tests/vue/test_sheetLayoutView.ts`: only rows with a height are bounded, and removing the blocks gives back the table.
- `tests/vue/test_styledCells.ts`: each border line's CSS, and `--ss-cell-border-top` / `--ss-cell-border-bottom` only for the lines the cell sets.

## Verification in the app

Demo (`yarn dev`) driven with Playwright: each case at 18px and 30px stored rows and with no stored height, before and after; imported xlsx fixtures with row heights; an xlsx and ods written by the card and opened again.
