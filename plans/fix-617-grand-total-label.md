# fix: GROUPBY's grand total says Grand Total beside subtotals (#617)

## Ground truth

Mac Excel 365's answers, as recorded by formulon in `tests/oracle/targets/mac-365-en_US/golden/groupby.golden.json`:
- `groupby_subtotal_depth_two`, `groupby_sort_2keys_total` and `groupby_percentof_subtotals` have subtotal rows, and their last row says `Grand Total`.
- Every case without subtotal rows says `Total`, with one key column or several.

## Change

- `grandTotalLabel(subtotalLevels)` in `group-by-math.ts` is a pure rule: `Grand Total` when at least one subtotal level is laid out, else `Total`.
- `groupByTable` labels its grand total row with it, at the bottom or the top.
- Tests:
  - the recorded cases;
  - the rule over levels below, at and above 1;
  - the existing subtotal tests now expect `Grand Total`.
- README notes the label.

## Left out

- PIVOTBY has no subtotals yet: row depth 2 answers `#VALUE!`. Its recorded subtotal case also says `Grand Total`.
- The default total_depth with several key columns: Excel lays out no subtotals there.

Both are in #619.
