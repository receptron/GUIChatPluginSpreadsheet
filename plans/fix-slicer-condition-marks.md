# Slicer buttons mark the values a column's condition keeps (#1353)

Part of #1108.

## Problem

A column holding a filter condition shows a row when its text is listed or its value meets the condition. The filter
menu ticks and disables the values some row shows by meeting the condition, with the tooltip "Shown by the condition".
A slicer on the same column does not: its buttons for those values look like any other, and clicking one off changes
nothing and gives no hint why.

Reproduced in the demo ("Filter Views" sample with a second slicer on column C served through a route rewrite, `>= 900`
applied on C from its menu, then a Cmd-click on the `1,200` button): the row count and the button stay as they were.

## Fix

- `useFilterMenuCondition` exposes `conditionKeptOf(col)`: the texts of column `col` some row shows by meeting its
  condition, from the existing pure rule `textsMeeting` (`filterConditionEdit.ts`). The menu's `conditionKept` is that
  rule for the menu's column.
- `slicerButtons(values, hidden, kept)` (`slicerState.ts`, pure) marks each button `kept`; a kept button counts as shown.
- `SlicerBar` disables a kept button and gives it the menu's tooltip, under the value's own text.
- `View` passes each slicer its column's kept texts.

## Tests

- `slicerButtons`: kept values are marked kept and shown, even when the hidden set names them; values not kept are
  unaffected; no kept set and an empty one behave as before; kept texts outside the listed buttons are ignored.
- `conditionKeptOf`: a conditioned column gives the texts meeting it; a plain list, no filter, and an unknown column give none.

## Out of scope

- The slicer's click rules (`slicerClick`) are unchanged: a plain click still asks to show only the value clicked, and
  the condition's rows stay shown, as in the menu.
