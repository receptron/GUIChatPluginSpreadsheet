# Fill series for text with numbers, day and month names, and date text (#1293)

Part of #1114. Follow-up to #1104. The HTML clipboard part of #1293 is a separate PR.

## What

Fill series on the card continues more seeds, as Excel's AutoFill does ("Fill data automatically in worksheet cells"):

- **Excel's built-in lists**: `Sun`–`Sat`, `Sunday`–`Saturday`, `Jan`–`Dec`, `January`–`December`, matched without
  regard to case and cycling. The step comes from the seed (`Jan, Apr` → `Jul, Oct, Jan`; one item steps by one), and
  each new cell is written in the case of the seed cell it continues (`MON` → `TUE`). A name in more than one list
  (`May`) takes the first list in that order, as Excel does.
- **Quarters**: `Qtr1`–`Qtr4`, `Q1`–`Q4`, `Quarter1`–`Quarter4` (a space before the number kept) cycle.
- **Text with a number** at its end (`Product 1` → `Product 2`), or at its start (`1st Period` → `2nd Period`), the
  number going on along the seed's line (`Item 1, Item 3` → `Item 5`), its leading zeros kept (`A001` → `A002`), an
  ordinal suffix kept right (`2nd`, `3rd`, `11th`, `21st`). Counting down past zero goes on by the number's size, as
  Excel writes `Item 1, Item 0, Item 1`.
- **A mixed seed** repeats its pattern; cells of the same kind (same list, same text around the number) form one line
  that goes on in order, so `text1, textA` → `text2, textA, text3, textA`. Other cells, numbers among them, are
  repeated as before.
- **Date text** the engine reads as a date, in any form it reads (`1/15/2025`, `15-Jan-2025`, `Jan 2025`, ISO), goes
  on as a dated cell does (by days, or by months when the seed is whole months apart), written back in the seed's own
  form: order, separators, zero padding, month name and its case. Day-first or month-first follows the card's locale,
  as the engine reads the text.

Text the engine reads as a date never counts as text with a number, and a formula never counts.

## How

- `src/vue/textSeries.ts` (pure): a seed cell read as a counter (list item, quarter, text with a number) or not; the
  counters grouped by kind; each group's continuation; the cells for the targets, `undefined` where a seed cell is
  repeated.
- `src/vue/dateTextForm.ts` (pure): the ways a date text can be written again (which run of digits or letters is the
  year, month and day, its padding and case). A form is taken only when it writes every seed back exactly and every
  new date it writes reads back as that date, so an ambiguous `1/2/2025` is settled by how the engine reads it.
- `src/vue/fillSeries.ts`: date text through `dateTextForm`; seeds that do not count on as numbers or dates go to
  `textSeries`; `seriesWrites` takes whether dates read day-first.
- `useCellBlocks` / `View.vue`: pass the locale's day-first reading through.

## Out of scope

User-defined custom lists, Flash Fill, growth trends, names in other languages.

## Verification

- Unit tests for each pure file, both directions (normal and malformed or mixed seeds).
- Old-vs-new differential of `seriesCells` / `seriesWrites` over generated seeds: every changed answer is a seed the
  new rules count on (list item, quarter, text with a number, non-ISO date text); numbers, dated cells and ISO text
  unchanged.
- Browser: fill series over `Mon`, `Jan`, `Product 1`, `1st Period` and `1/15/2025` on the demo.
