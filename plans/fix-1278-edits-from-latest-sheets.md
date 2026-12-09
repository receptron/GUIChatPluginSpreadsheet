# Tab and pivot changes start from the sheets last sent (#1278)

The tab bar (`useSheetTabs.ts`) and the pivot field editor (`usePivotEditor.ts`) build their change from
`resolvedSheets`, which updates only when a save lands. A tab or pivot change made while a cell edit is still
saving therefore starts from sheets without that edit, and its save, sent after the cell edit's, writes the
edit away. The cell editor, find and replace, undo and the JSON apply already start from the sheets held now.

## Change

- Both take `latestSheets` (`useSheetFile.ts`: the latest save still in flight, else the sheets shown) and
  build their change from it, as the JSON apply does.
- The pivot editor also reads the open pivot's entry from those sheets, found by its sheet, place and anchor
  (`openedAmong`). When it is no longer there, the change is refused with a reason rather than written over.
- Each editor still makes one change at a time while its own save runs.

## Verification

- A test through the real `useSheetFile` and the fake host: a cell edit, then before its save lands a pivot
  change, a tab rename and a tab add; the saved file keeps the cell edit and has the change. Checked to fail
  with the base put back to `resolvedSheets`.
- The full check chain; the View in a real browser (cell edit, then a pivot drag and a tab rename at once).
