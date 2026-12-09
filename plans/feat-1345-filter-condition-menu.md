# feat: a condition editor in the column filter menu (#1345)

Part of #1108.

## Problem

A filter view's column may hold a condition (`= <> < <= > >=`, one or two tests joined by and/or) beside its value
list; a row shows when its text is listed OR its value meets the condition. The column filter menu edits only the
value list: any tick on a conditioned column turns it into the value list it shows and drops the condition.

## Behaviour

- The menu has a small condition editor: operator and value, an optional second test joined by and/or, Apply, and
  Remove when the column holds one. A note says rows meeting the condition show as well as the ticked values.
- Applying a condition to a column without one replaces its value list (none ticked), as Excel's custom filter
  replaces the checkbox list; the user may then tick values to add rows (the union rule). Editing an existing
  condition keeps its value list.
- Ticking values on a conditioned column keeps the condition and edits its list. A value some row shows by meeting
  the condition is ticked and cannot be unticked (the union keeps it); its checkbox says so.
- Remove turns the column into the value list that shows now, so no row changes; the user then edits it.
- Values the list holds that the column no longer shows are kept as they were.

## Where

- `src/vue/filterConditionEdit.ts` (pure): the list after a tick, the filter after Apply, the texts the condition
  keeps, and the draft the editor holds read into a condition. Tested both ways in `tests/vue/`.
- `FilterMenu.vue`: the editor; `View.vue` wires its events into the card's filter state through
  `filterViewState.ts`'s hidden texts, so saving a view and the Excel download write the condition as before.
- Messages in every language.

## Proof

Unit tests for the pure module (normal and abnormal input, generated ticks keeping the union rule); a browser run on
the demo (apply, tick, remove, save view) with screenshots and the console read.
