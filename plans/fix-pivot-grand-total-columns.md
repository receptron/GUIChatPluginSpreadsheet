# fix: a pivot's grand-total columns with several value fields (#1386)

Part of #680.

## Problem

A pivot with a column field and several value fields draws its grand-total columns blank, whatever
the functions and the data. GETPIVOTDATA answers `#REF!` for those cells, matching the blank.

The pivot is drawn as PIVOTBY's layout, and Excel's PIVOTBY does leave that column blank for several
value columns (formulon goldens `pivotby_multi_values_basic`, `pivotby_multi_all_axes`). An Excel
PivotTable does not: with several data fields and a column field it draws a grand-total column per
value field, each that field's function over the row's source rows, and GETPIVOTDATA reads it.

## Decision

PIVOTBY and GROUPBY keep their answers (they match Excel's recordings). Only the pivot table changes:
its grand-total columns hold each value field's total, and GETPIVOTDATA reads them. Every other cell
of every pivot stays as it is.

## Rule

`src/engine/pivotGrandTotals.ts` (pure):

- `leavesGrandTotalsBlank(fields)`: whether PIVOTBY leaves the grand-total columns blank — column fields
  and more than one value field.
- `grandTotalsFilled(table, totals)`: the LET tail that keeps the drawn table but replaces its last
  columns' body with the totals block: one GROUPBY per value field (its function, the pivot's rows, row
  depth and filter), header row dropped, value column kept, side by side. GROUPBY lists the row nodes in
  PIVOTBY's order, subtotal rows included, so the block lines up with the body rows. A table that is one
  error stays that error.

`pivotFormula` applies it after drawing the table (plain or diagonal pick) and before the empty shell
and filter rows. `getPivotDataMath` drops the clause refusing the column grand total of several value
fields.

## Paths that see it

- drawing / refresh (pivotAnchors → pivotFormula), so the View, the reply and the .xlsx download, which
  writes drawn values.
- GETPIVOTDATA (reads the source; its refusal goes).
- README and the pivot schema text say the layout is PIVOTBY's: they get the exception. SYSTEM_PROMPT is
  not touched (#1274).

## Proof

- Old-vs-new differential over generated pivots (scratch harness, old `pivotFormula.ts` copied
  verbatim): every changed cell is a grand-total column cell of a pivot with column fields and several
  value fields, blank before; no other cell changes.
- `tests/engine/test_pivotGrandTotals.ts`: the rule's predicate and formula shape, both directions.
- `tests/engine/test_pivotTableProperty.ts` (prints `PIVOT_SEED`): the generator also makes several value
  fields under column fields with mixed functions; every value cell, grand-total columns included,
  equals GETPIVOTDATA with its labels, and every other cell still equals the hand-written PIVOTBY.
