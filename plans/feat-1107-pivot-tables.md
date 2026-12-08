# Pivot tables as workbook objects, and GETPIVOTDATA (#1107)

Part of #1114.

A sheet gains an optional `pivots` list beside `name` and `data`. Each pivot names its source, the
cell it is placed at, its row fields, its column fields and its value fields with an aggregation. The
pivot is drawn by calculating PIVOTBY (GROUPBY when it has no column fields) at that cell, so it is
recalculated whenever its source changes, and `GETPIVOTDATA` reads values out of it as Excel does.

## Vocabulary

```json
"pivots": [{ "source": "Data!A1:E200", "at": "H2", "rows": ["Region", "Product"], "columns": ["Quarter"],
             "values": [{ "field": "Sales", "function": "SUM" }] }]
```

- `source`: a range whose first row holds the field names (the sheet's own when no sheet is named).
  Blank rows and columns at its edges are trimmed (TRIMRANGE), so a generous range is fine.
- `at`: one cell on the pivot's sheet, its top-left corner.
- `rows` (at least one), `columns` (optional): field names, matched to the header without case.
- `values` (at least one): `field` and `function`, one of SUM, COUNT, COUNTA, AVERAGE, MAX, MIN,
  PRODUCT, MEDIAN, STDEV.S, STDEV.P, VAR.S, VAR.P; SUM when left out. All value fields take the same
  function: PIVOTBY applies one function to every value column, so a pivot whose value fields ask for
  different functions is not drawn and the reply says so.

## Layout

PIVOTBY's own (field headers shown; subtotals for every row and column field but the last; grand totals),
so a pivot's cells equal the matching PIVOTBY formula's answer by construction. Labels are the engine's
(`合計` / `総計`, groupByLabels.ts). A pivot whose anchor cell holds something is not drawn; one whose
table would cover written cells shows `#SPILL!` like any spill.

## GETPIVOTDATA(data_field, pivot_table, [field1, item1], …)

- `pivot_table`: any cell of a pivot's drawn area (a range: its top-left cell). Any other cell is
  `#REF!`, as Excel answers for a cell that is in no pivot table.
- `data_field`: a value field's name, or Excel's caption for it (`Sum of Sales`), without case.
- Each pair names a row or column field and one of its items (without case). The value is the
  aggregation over the source rows those items select, computed with GROUPBY/PIVOTBY's aggregator
  (groupAggregator.ts), as the pivot cell holding it is.
- `#REF!` when what the arguments describe is not a cell the pivot shows: an unknown field or item, a
  field given twice, row (or column) fields that are not a leading run of the pivot's (no subtotal of
  them is drawn), an intersection with no source rows (a blank cell), or the column grand total of a
  pivot with column fields and several value fields (PIVOTBY leaves it blank).
- Errors, read left to right as written: an error written in `data_field` (not read from a cell),
  then the first error a field argument holds, then `#REF!` for a cell that is in no pivot. The
  recorded Excel cases show each of these alone; none pairs the first two, so their order is the
  arguments' order.

## Pieces

- `src/engine/pivotTables.ts` (pure): reads `pivots`; an unreadable pivot is left out and named.
- `src/engine/pivotFormula.ts` (pure): a pivot as the PIVOTBY / GROUPBY formula drawing it.
- `src/engine/pivotAnchors.ts` (pure): a sheet's cells with each pivot's formula at its empty anchor;
  the calculator places them before calculating, so the stored cells never hold them.
- `src/engine/pivotLookup.ts`: the pivot whose drawn area holds a cell (FunctionContext.pivotTableAt).
- `src/engine/functions/getPivotData.ts` and `getPivotDataMath.ts` (pure part): GETPIVOTDATA.
- `src/core/engineSheets.ts`: one `toEngineSheet` for every place a stored sheet is calculated, so a
  pivot is drawn in the card, the reply, the CSV and the Excel download alike.
- `src/core/pivotProblems.ts`: the reply names pivots that could not be read or placed, and any whose
  anchor calculates to an error (`pivotAnchorValues.ts` calculates the workbook only when asked).

## Download to Excel

The pivot is written as its values: the anchor holds no stored formula, so the export writes the
answers. Writing a real PivotCache / PivotTable part is left out (the issue scopes it out), and
GETPIVOTDATA is not on the export's formula allowlist, so its answer is written too.

## Left for follow-ups

- A field editor in the View (drag fields between rows, columns and values): #1180.
- Filters (Excel's report filter fields), per-field functions, GETPIVOTDATA over a PIVOTBY spill.

## Verification

- Property: for generated sources and pivots, the pivot's cells equal the matching PIVOTBY formula's
  answer, and every value cell the pivot draws equals GETPIVOTDATA with its labels.
- The recorded Excel GETPIVOTDATA cases (all over cells in no pivot) answer as Excel.
- The documented examples (Microsoft, Google) over a pivot built from their data.
- The card in a real browser on the demo.
