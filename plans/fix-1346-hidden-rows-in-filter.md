# fix: a row hidden inside a filtered range counts as filtered (#1346)

Part of #1108.

## Rule

Excel keeps no "filtered" mark on a row: a file holds only `hidden="1"` (ECMA-376 `row`). While a filter with a
criterion is on, every hidden row inside its range is a filtered row, whatever hid it, so SUBTOTAL 1–11 skips it as
well as 101–111, and AGGREGATE's hidden-row options do.

Evidence in IronCalc's `tables.xlsx` (Excel-saved):
- `filters`: Table4 filters `> 20`; row 6 (45) meets it yet is hidden. Excel caches `B8 = SUBTOTAL(9, B3:B6)` and
  `B10 = SUBTOTAL(9, Table4[Cats])` equal to `SUBTOTAL(109, …)`: the row is left out as filtered.
- `Functions Hidden`: Table17 has an AutoFilter range with no criterion and hand-hidden rows inside it. There
  `SUBTOTAL(9, …)` and `SUBTOTAL(109, …)` differ: without a criterion the rows stay hidden by hand.

## Where it lives

In the filtered-row set the engine receives, not on import: the same rule then holds for an opened file, for a row the
user hides on the card while a filter is on, and for the answers written into a download.

- `src/engine/filterRangeRows.ts` (pure): the filtered spans plus the hand-hidden spans clipped to the filter's rows.
- `withFilteredRows` (core): a sheet with a filter (rows given, even none) gets its hand-hidden data rows (below the
  header) as filtered too. A sheet without a filter is unchanged.
- `useShownCalculation`: the shown sheet passes no rows when the card filters nothing, so the rule only applies with a
  filter on.
- `sheetsAsWritten` (download): under a written AutoFilter range, hidden rows inside that range count as filtered, as
  Excel reads the file back. Without a range (beside a table) nothing changes.

The card still draws the row hidden; only SUBTOTAL/AGGREGATE change. Round trip: a downloaded file reopens with the
same view and the same hand-hidden rows, so the same rows count as filtered.

## Proof

- `filters!B8`, `filters!B10` leave `KNOWN_DIFFERENCES`; every other cached answer still matches.
- Differential: old and new `withFilteredRows` / `sheetsAsWritten` and the SUBTOTAL/AGGREGATE answers over generated
  sheets without a filter must be identical; harvested as a permanent property test.
