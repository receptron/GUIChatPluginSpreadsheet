# PIVOTBY relative_to 1–4 (#666)

## Goal

PIVOTBY's 11th argument chooses the total a two-parameter function (PERCENTOF, `LAMBDA(part, whole)`) is given as its second argument. Only 0 was read; 1–4 were `#VALUE!`.

## Rule (Microsoft's docs; formulon's `PivotCalc::cell_agg` and `axis_parent`)

For the cell where row node R meets column node C, the second argument holds the rows of:

| relative_to | total |
|---|---|
| 0 / left out | C (the column total) |
| 1 | R (the row total) |
| 2 | every included row |
| 3 | R within C's parent |
| 4 | C within R's parent |

A node's parent is the node with one key fewer. For a first-level node, the whole axis, or a node on a single-key axis, it is the whole axis. Parents are found whether or not subtotals are shown.

The value is truncated. TRUE reads as 1 (recorded). Any other number is `#VALUE!`, and so is text (recorded: 5, -1, `"x"`). A one-parameter function ignores the argument.

## Shape

- `src/engine/functions/pivotRelativeTo.ts` is pure:
  - `relativeToOf`
  - `parentRows`
  - `relativeAxes`, which caches parents per node
  - `relativeRows`
- `pivotLayout.ts`: `cells` takes the whole from `relativeRows`. `PivotOptions.relativeTo` carries the choice.
- `group-by.ts`: `relativeToArg` replaces the old rejection.

## Tests

- `tests/engine/test_pivotRelativeTo.ts`: each mode, the parent rule, and abnormal input (no rows, missing keys, refused numbers).
- `tests/engine/fixtures/pivotby-relative-to-excel.json`: the ja-JP recorded PIVOTBY cases that pass relative_to. Excel's labels 合計 and 総計 are read as Total and Grand Total. `groupByRecorded.ts` loads them beside the en-US cases.
- Run `npx tsx --test tests/engine/test_groupByExcel.ts` before and after.
