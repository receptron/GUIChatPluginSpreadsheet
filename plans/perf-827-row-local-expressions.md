# SUMPRODUCT over expressions of tall ranges past the sheet (#827, part of #676)

## Problem

`SUMPRODUCT(--(A1:A1048576="x"),B1:B1048576)`, `SUMPRODUCT((A1:A1048576>0)*B1:B1048576)` and
`SUMPRODUCT(--ISBLANK(A1:A1048576))` still take time that grows with the height written, though every
row past the data is blank. Elements past the sheet are already shared, but the expression still answers
a table of one cell per row, and SUMPRODUCT then multiplies and adds every row of it.

## Rule

An expression *answers row by row* when each row of its answer is read from the same row of every tall
range and from nothing else that changes from row to row. Told from the text alone
(`src/engine/rowLocalExpression.ts`, pure): operators, literals, single cells, one-row ranges, logicals,
errors, and calls to a fixed list of functions that take one value per argument. Every range taller
than one row must span the same rows. A space, a union, an array constant, a name, or any other function
refuses.

For such an expression every row whose cells are all blank past the sheet answers as any other such row.
So it is evaluated over its ranges cut two rows past the sheet; the rows above are kept and the first
row past the sheet stands, column by column, for all the rows below (a *filler*, `SparseGrid.fillers`).
Two rows, because an answer read from no tall range (`IF($A$3,B3:B9,1/0)` with A3 blank answers one
value) has one row, which a cut of one row past the sheet could not tell from one row of the ranges.

The shortcut is taken only when reading every tall range calculates nothing (no read traced, no table
still to be calculated could spill into it, every formula in it answered), so the cut evaluation
calculates the same cells in the same order as the full one.

## Sum

`src/engine/filledProducts.ts` (pure): kept places are summed as `sumOfSparseProducts` sums them; each
unkept place of a column adds the product of the fillers there. Added in one step, those products give
what the dense sum gives only when no addition rounds — every product a whole number and the total of
their sizes within the integers a double holds exactly — or when every filler product is zero. Otherwise
it declines and SUMPRODUCT evaluates only the filler arguments densely, as now. Errors answer the first
in reading order, a filler error standing at its column's first unkept place.

## Proof

- Old/new differential over generated workbooks (`tests/engine/rowLocalGenerator.ts`: comparisons,
  arithmetic, `--`, value functions, IF / IFERROR, text, decimals, error cells, spills into the ranges,
  far values, other-sheet ranges, and refused shapes): whole results identical.
- Permanent tests: the generated workbooks answer as the same sheets written out with blank cells
  (`test_rowLocalGenerated.ts`); `sumOfFilledProducts` against the dense sum over generated grids;
  `rowLocalTallRanges` accepts and refuses in both directions.
- Full suites, single-sheet census old vs new on all four targets, `yarn bench` old vs new.

## Left out

Full-width expressions, nested TRANSPOSE, FILTER / SORT / TAKE over full columns (the other #676 items).
