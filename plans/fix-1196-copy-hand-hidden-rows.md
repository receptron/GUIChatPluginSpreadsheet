# Copy keeps rows hidden by hand (part of #1196)

## Problem

A copy of the card's selection (`copyText` in `useCellSelection.ts`) leaves out every row the card hides: the filter's and
the ones the sheet's layout hides (`rows` entries with `hidden`). Excel copies rows hidden by hand; only while the sheet is
filtered does it copy the rows that show. Reached from the card: open the editor on a cell, shift-click past a row the layout
hides, copy; the hidden row is missing from the clipboard text.

## Rule

- `rowsACopyLeavesOut(filterOn, hiddenRows)` (`src/vue/copiedRows.ts`, pure): every row the card hides while the card's
  filter is on, none otherwise. Excel keeps one hidden flag per row, whatever hid it, so while filtered it cannot copy a row
  hidden by hand that the filter would have shown; the card follows that.
- `useCellSelection` takes `filterOn` (the View's filter state has at least one column filter) and routes the copy through
  the rule. The status line keeps leaving every hidden row out, as Excel's status bar does.
- Paste and fill are unchanged: they already skip only the filter's rows.

## Tests

- `tests/vue/test_copiedRows.ts`: both directions of the rule, an empty set, and the text `rangeAsTsv` writes with it.
- `tests/vue/useCellSelection.test.ts`: the composable as the View wires it: a hand-hidden row copied with no filter, every
  hidden row left out with one, the status line the same either way.
