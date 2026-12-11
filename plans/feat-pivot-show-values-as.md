# feat: pivot Show Values As and date grouping (#1490)

Part of #1480.

## Ground truth

- Excel's PivotTable Show Values As: % of Grand Total, % of Column Total, % of Row Total. Each cell is
  the field's function over its source rows divided by the same function over its total's rows;
  totals are shares too (a grand total row of % of Column Total is 100%).
- Excel's Group (Years / Quarters / Months), with labels kept unique across years as pandas'
  `pd.Grouper(key, freq="YS"|"QS"|"MS")` keeps them.
- Numbers: pandas 3.0.5, `tests/tools/generate_pivot_options_reference.py` (groupby with
  Grouper, the row, column and grand totals, divided as above).

## Design

- `values[i].showAs`: `percentOfGrandTotal` | `percentOfColumnTotal` | `percentOfRowTotal`.
  Drawn as a two-parameter LAMBDA (`AGG(part)/AGG(whole)`) with PIVOTBY's relative_to naming the
  total (2, 0, 1). GROUPBY has no relative_to and passes the whole column, so without column fields
  the column total is the grand total and a row's total is the row itself (`AGG(part)/AGG(part)`).
- Value fields shown against different totals: one PIVOTBY per relative_to, side by side, each
  field's column taken from its own call (the existing diagonal pick, offset by the call).
- `rows` / `columns` entries may be `{field, group}` with `year` | `quarter` | `month`: the column
  is read with each date serial replaced by its label (`2024`, `"2024-Q1"`, `"2024-01"`); text,
  blanks and numbers no date has stay as they are.
- GETPIVOTDATA: an item of a grouped field is its label; a share field divides by its total's rows.
- The pivot field editor keeps a field's group (across rows and columns) and a value's showAs.
- A pivot without these options reads and draws exactly as before (no new keys on the read pivot).

## Out of scope

- Running Total In and Difference From: no PIVOTBY primitive draws them, and how Excel fills their
  subtotal and grand-total cells cannot be checked here. Left for a follow-up.
- % of Parent Row/Column Total, and editing showAs / group in the field editor.
