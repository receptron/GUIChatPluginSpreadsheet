# fix: sort text in Excel's order, not natural order (#608)

Part of #557 (item 6). #602 left open whether the view-only sort should compare text as Excel does or in natural order.

## Decision

Excel's order. The card is where a person checks an agent's workbook against Excel or Sheets, and both compare text character by character, so "item 10" sorts before "item 9". A card that sorts differently from the workbook's own application makes the reviewer doubt the data rather than the view.

## Change

- `src/vue/sortView.ts`: the collator drops `numeric: true`. Case is still ignored (`sensitivity: "base"`), as in Excel's default sort, and ties keep stored order.
- `tests/vue/test_sortView.ts`: text holding numbers sorts character by character in both directions; text differing only in case ties and keeps stored order.

## Scope left out

Excel's word sort also ignores hyphens and apostrophes; the collator's handling of punctuation is left as it is.
