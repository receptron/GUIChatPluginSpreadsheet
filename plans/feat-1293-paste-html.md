# Paste from the HTML clipboard (#1293)

Part of #1114. The paste part of #1293; fill series is #1296.

## What

A paste reads the clipboard's HTML when it holds one table and nothing else (as Excel and Google Sheets put a copied
range there), falling back to the tab-separated text otherwise. The HTML carries what the text loses:

- **Excel**: the raw number (`x:num="1234.5678"` behind `1,234.57`), a logical (`x:bool`), text kept as text
  (`x:str`), and the cell's number format from its class's `mso-number-format` in the `<style>` block or its own
  `style` (CSS escapes decoded; Excel's named formats such as `Short Date`, `Percent`, `Standard` mapped to codes).
- **Google Sheets**: `data-sheets-value` (number, text, logical) and `data-sheets-numberformat`.
- **Both**: a merged cell (`colspan` / `rowspan`) lands on its top-left cell, the rest empty; an in-cell line break
  (`<br>`) is a line break; entities decoded; source line wrapping collapsed as HTML collapses whitespace.

A number pasted with a format writes that format; any other pasted value keeps the replaced cell's format and style,
as the text paste does. A cell with no raw value is read as the text paste reads its field.

## Out of scope

Formulas (`x:fmla`, `data-sheets-formula`) paste as their values: Sheets writes them in relative R1C1, for which the
engine has no converter to A1, and Excel's are A1 relative to a source cell the clipboard does not name. Styles
(bold, colours) are not read.

## How

- `src/vue/htmlTable.ts` (pure): the single table of an HTML fragment as a grid of cells (attributes, shown text),
  spans placed, or null when the fragment is not one table alone.
- `src/vue/clipboardCells.ts` (pure): a cell's pasted value from Excel's and Sheets' attributes and the table's
  number-format styles.
- `src/vue/cellPaste.ts`: a pasted value may carry its number format; `pastedTable(html)` / `pastedValues(text)`.
- `useCellBlocks.paste(text, html)` and `View.vue` read `text/html` alongside `text/plain`.

## Verification

Unit tests both ways (Excel and Sheets fragments as they put them on the clipboard; malformed, nested, multi-table,
empty and surrounding-text HTML); a browser paste on the demo with a synthetic clipboard event carrying both types.
