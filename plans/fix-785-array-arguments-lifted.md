# fix: an array where a function takes one value answers element by element (#785)

Part of #680 (row "An argument given an array is not lifted element by element").

## Goal

A function that reads a list beside single-value arguments (a guess, a rate, an x, a field, a k, a size, a flag) answers `#VALUE!` here when one of those arguments is given an array. Excel calls the function once per element and answers in the array's shape; a call that answers a table (SEQUENCE, LINEST) gives that table's first cell per element.

## Approach

- The engine already lifts arguments element by element (`liftedOperands` → `evaluateCallOverArrays`), driven by `PARTLY_ELEMENTWISE` in `registry.ts`, which lists the single-value places of functions that also read a list. Add the places, no per-function code:
  - SEQUENCE: every argument. IRR: guess. MIRR: both rates. XNPV: rate. XIRR: guess.
  - FORECAST, FORECAST.LINEAR: x. LINEST, LOGEST: const and stats. TREND, GROWTH: const.
  - The twelve D-functions: field, given an array but not a reference. Excel reads a reference there as one field, so two cells (`DSUM(A1:F11,E1:F1,A14:A15)`, `INDIRECT("F1:G1")`) stay `#VALUE!` as recorded.
  - LARGE, SMALL, PERCENTILE(.INC/.EXC), QUARTILE(.INC/.EXC): k. Aliases are listed by their own name, since a call is matched by the name it is written with.
- CHOOSECOLS / CHOOSEROWS do not lift: an index given as an array picks each of its numbers in reading order (`CHOOSECOLS({1,2,3},{-1,1})` is `{3,1}`). Each index argument is read as a list of numbers (`numberCellsArg`, split out of the reading SORT's index already uses). An index array of several rows and columns is `#VALUE!`, as recorded; arguments are read left to right, so an earlier failing index answers first.

## Left out

- INDIRECT over an array (answers references; a different mechanism).
- `GAMMADIST({0,0},1,1,FALSE)`: the lift already happens; the difference is GAMMADIST's value at x=0 (distribution domain row).
- `INDEX(table,n)` on a two-row table with one index answers one cell where Excel answers the row; the CHOOSECOLS/CHOOSEROWS cases wrapped in INDEX stay different for that reason.
- RANK, PERCENTRANK and other functions with a single-value place beside a list, which have no recording.

## Verification

- Census old (origin/main) against new over every golden mentioning a touched function, all four targets: cases newly matching, none stopped matching.
- Differential over generated calls: each touched function with a scalar, row, column and 2-D array (and mismatched sizes) in each argument place, old engine against new. Every changed answer must equal the element-by-element answer built from scalar calls of the old engine (the property), with `#N/A` past the end of a shorter array.
- The generator and the property become a permanent test.
