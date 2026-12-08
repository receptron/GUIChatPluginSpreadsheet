# A function per pivot value field (#1180, part 2)

Part of #1180 (Part of #1114). Until now every value field of one pivot had to take the same
function, because PIVOTBY applies one function to every value column, and a pivot asking for
`Sum of Sales` beside `Average of Price` was refused. Excel's PivotTable takes a function per value
field; this lifts the limit.

## Decision: one PIVOTBY with a row of functions, its diagonal picked

Three ways were weighed:

1. **One PIVOTBY per value field, side by side (HSTACK).** Rejected: each call lays its own column
   keys across, so the value fields come out grouped by field (all of Sales, then all of Price)
   instead of side by side under each column key, as Excel's PivotTable and PIVOTBY with several
   values lay them out. Re-ordering the columns afterwards would need the same index arithmetic as
   option 3, over several calls instead of one.
2. **A LAMBDA choosing the function by value column.** Not possible: PIVOTBY gives a function only the
   group's values, not which value column they came from.
3. **One PIVOTBY given a row of functions, `HSTACK(SUM, AVERAGE)`** (supported since #1107's
   GROUPBY / PIVOTBY work). It aggregates every function over every value field, under each column key
   in the order function-major, value-minor, under an extra row naming the functions. Picking, under each
   column key, function *i* over value field *i* (the diagonal) and dropping the row of function names
   gives exactly the layout of one PIVOTBY with several values — headers, subtotal and grand total
   columns, and the blank column grand totals PIVOTBY leaves for several values — with each field
   aggregated by its own function. Chosen.

The cost is that the call aggregates n² columns for n value fields; n is small (a handful), and the
formula is used only when the functions differ: a pivot whose value fields share one function is
drawn by the same formula as before.

## Pieces

- `src/engine/pivotTables.ts`: a pivot keeps a function per value field (`functions`, parallel to
  `values`); the "same function" refusal is gone.
- `src/engine/pivotFormula.ts`: the plain call when the functions agree, the diagonal pick otherwise.
- `src/engine/functions/getPivotData*.ts`: `data_field` names a value field by name or by its own
  function's caption (`Average of Price`); its value is that field's function. A field given twice
  with two functions (`Sum of Sales`, `Average of Sales`) is told apart by the caption; the bare name
  reads the first, as Excel reads a field name that two value fields share.
- Tool schema and README: the per-field function.

## Verification

- Property: for generated sources and pivots whose value fields share one function, the diagonal
  formula draws exactly what the plain call draws (so the pick and the dropped row are right for any
  number of row, column and value fields).
- Property: for generated pivots with mixed functions, each value field's columns of the drawn table
  equal the same columns of the plain pivot whose every value field takes that field's function, cell
  for cell, under every column key, and
  GETPIVOTDATA with each drawn cell's labels and its field's caption answers the cell.
