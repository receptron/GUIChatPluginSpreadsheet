# Whole references across sheets share one size (#757)

Found during #676.

## Problem

`boundWholeReferences` bounds each whole-column reference to its own sheet's data height and each
whole-row reference to its own sheet's data width. Excel's whole references all have the full
axis length, so a pairing function (SUMPRODUCT, SUMX2MY2 family, SUMIFS/COUNTIFS/AVERAGEIFS,
CORREL family, XLOOKUP, FILTER, element-wise arithmetic) sees two sizes where Excel sees one.

## Fix

Two passes in `wholeReferences.ts` (pure, extent reader injected):

1. Read every whole reference of the formula (outside string literals) and its sheet's extent, in
   the order the references are written (the extent reader settles spills reaching the reference).
2. Bound every whole-column reference to the tallest of those sheets, every whole-row reference to
   the widest. A reference to a missing sheet is left as written and does not count.

Everything past a sheet's data is blank, so a taller bound reads the same cells. A formula whose
whole references name one sheet, or sheets of one height, is rewritten exactly as before.

## Left out

- The size of a lone whole reference (`ROWS(A:A)`, `COUNTBLANK(A:A)`, `COUNTIF(A:A,"")`) and a whole
  reference paired with an explicit range: bounding to the full axis would answer them, but every
  element-wise expression over a whole column would then be built at full height; that needs
  #676's sparse element-wise evaluator.

## Verification

- Unit tests of the rewrite (common height and width, missing sheet, unchanged single-sheet forms).
- Generated workbooks with sheets of different heights: each whole-reference formula answers as the
  formula with every reference written out to the common height, and, for the functions with sparse
  readers, as the formula written out to the full column; time-bound.
- Old vs new over generated formulas: identical wherever the referenced sheets share a height.
- Census over the recorded goldens, old vs new.
