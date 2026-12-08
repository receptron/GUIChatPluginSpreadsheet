# GROUPBY and PIVOTBY: several aggregations at once (#1083)

## Problem

`=GROUPBY(A2:A6,C2:C6,HSTACK(SUM,AVERAGE))`, the `VSTACK` form, and `=PIVOTBY(…,HSTACK(SUM,COUNT))`
answer `#VALUE!`. Excel 365 takes a vector of functions there: "A vector of lambdas can be provided.
If so, the output will have multiple aggregations. The orientation of the vector will determine whether
they are laid out row- or column-wise" (Microsoft's GROUPBY page).

## Ground truth

- formulon's goldens (Mac en-US / ja-JP, Win ja-JP `groupby` / `pivotby`) record no case with a vector
  of functions, and formulon itself takes one function only. Nothing recorded to match.
- Exceljet's GROUPBY page describes Excel's output:
  - `HSTACK(COUNT,SUM)` with field_headers 1: a header row added automatically, blank over the key
    column, then `COUNT`, `SUM`.
  - Custom labels: `VSTACK(HSTACK(COUNT,SUM,PERCENTOF),{"Count","Cost","%"})`, exactly one label per
    function, else `#VALUE!`.
  - field_headers 3 adds the source headers as a second header row, below the function row.
- pandas `df.groupby("k")["v"].agg(["sum","mean"])` for the numbers.

## Rule

The function argument, when written as `HSTACK(…)` / `VSTACK(…)` (nested as needed), is read as a grid:
each leaf a function (a name, a LAMBDA, PERCENTOF) or a value (labels). The grid must be:

- one row of functions: laid out across (one column per function per value column);
- one column of functions: laid out down (one row per function per group, a label column after the keys);
- two rows, one of functions and one of labels (as many): across, with those labels;
- two columns likewise: down, with those labels;
- anything else: `#VALUE!`. A leaf that is neither a function nor an error-free value answers what
  the single function argument answers for it (a name of no function `#NAME?`).

A grid of one function is that function: the answer is the single-function answer, cell for cell.
Unlabelled vectors label each function by its name in capitals; a LAMBDA is labelled `LAMBDA`.

The text pass that turns a function name used as a value into `#VALUE!` (`functionValues.ts`) keeps the
names inside such a stack, but only when the stack is written as GROUPBY's or PIVOTBY's function argument
(alone in brackets, or nested in another stack that is); everywhere else they stay `#VALUE!`.

Pure parts: `groupFunctions.ts` (stack parsing, grid shape),
`groupFunctionLayout.ts` (where the aggregate columns and labels go), `groupByLabels.ts` (`functionLabel`). The existing GROUPBY/PIVOTBY files take a `GroupFunctions`
instead of one `Aggregate`; the single-function path builds one with one aggregate and no labels.

## Choices nothing records (recorded on #680)

1. Several value columns × several functions across: function by function (all value columns under the
   first function, then the second), since Excel puts the function row above the source header row.
2. Down: a label column right after the keys; each group's keys repeat on each of its function rows,
   totals too; with field headers the label column's header is blank.
3. sort_order by a value column: across, it counts the answer's columns (keys, then every function's
   value columns); down, the value columns once, ordered by the first function.
4. A LAMBDA's automatic label is `LAMBDA`.
5. PIVOTBY's grand-total column stays blank only for several value columns (the recorded rule), not for
   several functions over one value column.
6. A one-function vector (`HSTACK(SUM)`) is that function, without a label row.

## Out of scope

Function vectors held in a name or cell (`LET(f,HSTACK(SUM,MAX),GROUPBY(…,f))`): only a written stack.

## Verification

- Tests both ways in `tests/engine/test_groupFunctions.ts`: layouts, labels, totals, headers, sorting,
  errors (two-dimensional grids, label count mismatch, bad leaves).
- Property: each function's columns of a multi-function answer equal the single-function GROUPBY.
- Old/new differential over generated single-function GROUPBY/PIVOTBY formulas: identical.
- Census before/after on the groupby/pivotby goldens: none lost.
