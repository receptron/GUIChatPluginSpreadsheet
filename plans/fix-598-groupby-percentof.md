# GROUPBY and PIVOTBY take PERCENTOF, or a LAMBDA of two parameters (#598)

## Problem

`=GROUPBY(A2:A7,B2:B7,PERCENTOF)` answered `#VALUE!`: the function argument had to take one argument, and PERCENTOF takes two. Excel accepts it. #548 lists the gap.

## Ground truth

formulon oracle, Excel 365 Mac en-US:
- `groupby.golden.json`: `groupby_percentof_bare`, `_lambda`, `_subtotals`, `_filtered`, `_range`
- `pivotby.golden.json`: `pivotby_percentof_bare`, `_lambda`

What they show:
- GROUPBY: every row, subtotals included, is a share of all the included values. The grand total is 1. Rows that filter_array leaves out are left out of the whole as well.
- PIVOTBY: each cell is a share of its column's total, which is the default `relative_to`. The Total column is a share of the grand total, and the Total row is 1.

## Rule

- `group-by-math.ts` is pure. Its `Aggregate` is given a group's values and the values they are a share of:
  - in `groupByTable`, all the included rows of that value column, for groups, subtotals and the total alike;
  - in `pivotTable`, the cell's column group's rows, or all the included rows in the Total column.
  - Sorting by total uses the same cell the answer shows: the Total column cell for a row group, and the Total row cell for a column group.
- `let-lambda.ts` `groupAggregatorFor` tries the function argument with one parameter first, so SUM (which takes two as well) still adds up the group alone. If that fails, it tries two parameters (PERCENTOF, or `LAMBDA(x,y,…)`) and gives them the group's values and the whole. This matches formulon's `aggregator_arity` (`groupby_pivotby/common.cpp`), which picks two exactly when the function needs two. So IF, which needs two, is given both tables and answers `#CALC!`. A function that needs three is still `#VALUE!`.
- `group-by.ts` calls `groupAggregatorFor`.

## Changed behaviour

`GROUPBY(…, LAMBDA(a,b,…))` used to be `#VALUE!`. It now gives the group and the whole, as Excel's recorded `LAMBDA(x,y,PERCENTOF(x,y))` case does.

## Left alone

- PIVOTBY's `relative_to` stays `#VALUE!` when given. There are no recorded answers for its other values.
- ROLLING keeps `aggregatorFor` (one parameter). PERCENTOF there is still `#VALUE!`.
- With subtotals, Excel labels the last row `Grand Total` (`groupby_subtotal_depth_two`). Here it reads `Total`. That label is a separate bug, so the subtotal test compares only the shares.
