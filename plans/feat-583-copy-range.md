# feat: copy a selected range as tab-separated text (#583)

Part of #557. Builds on the selection from #573.

## Problem

The card offered no way to take a block of cells elsewhere. A person who wanted the agent's figures in their own sheet copied text cell by cell, or downloaded the whole workbook.

## Change

- `src/vue/copyRange.ts` (new, pure):
  - `tsvField` wraps a cell holding a tab, a line break or a double quote in quotes, with its quotes doubled. Sheets and Excel read a paste this way, so the cell stays one cell.
  - `rangeAsTsv` writes the range as one line per row, cells split by tabs. A cell past the data is empty, so the block keeps its shape.
  - `displayTexts` gives each calculated cell the text the table shows, using SheetJS's own cell formatter. The table is drawn by SheetJS from the same values.
- `src/vue/useCellSelection.ts`: `copyText` calculates the sheet with display formatting at copy time and returns the selection's text. It returns null when nothing is selected.
- `src/vue/editableTarget.ts` (new): `isEditableTarget`, so a copy from a text field is left to the browser. `useMiniEditor.ts` still holds its own copy of the same check. Moving that one here touches the lines open PR #570 changes, so it waits for #570.
- `src/vue/View.vue`: a `copy` listener on the document. With a selection shown and the focus outside a text field, it puts the text on the clipboard. Otherwise the browser copies as before.

## Tests

- `tests/vue/test_copyRange.ts` covers:
  - quoting, in both directions: plain text, tabs, line breaks, CRLF, quotes;
  - lines and tabs, and ranges past the data;
  - display text: formatted text, float noise, logical values, gaps, large numbers;
  - a generated property, with the seed printed: `displayTexts` equals the text `sheet_to_html` writes into each cell of the same values.

## Verified in the real View

The demo was driven in headless Chromium with clipboard access:
- After A2 and a shift-click on D4, Ctrl/Cmd+C put the block on the clipboard as it appears. `$1,234.50` stays as shown, TRUE is written in capitals, and the cells holding a tab and a quote are quoted.
- Ctrl/Cmd+C in the cell editor's input copied the input's own text.
- With one cell open and no range, the clipboard was left as it was.
- There were no console errors.
