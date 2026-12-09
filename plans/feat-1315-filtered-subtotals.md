# SUBTOTAL and AGGREGATE leave filtered rows out (#1315)

Part of #1114; follow-up of #1108 (filter views, #1191) and two items of #1196.

## Rule

Excel leaves a row its filter hides out of SUBTOTAL with every function number (1–11 and 101–111), a row hidden by
hand only with 101–111, and both out of AGGREGATE only with options 1, 3, 5 and 7 (Microsoft's SUBTOTAL and AGGREGATE
pages). `src/engine/filteredRows.ts` holds it as `leavesRowOut(total, hiding)`, pure; a row both filtered and hidden
by hand counts as filtered.

## Engine

- `SheetData.filteredRows` beside `hiddenRows`; `rowHidingReader` (hiddenRows.ts) tells a reference's row as `shown`,
  `hidden` or `filtered`, and the function context carries it as `rowHiding` in place of the boolean `isRowHidden`.
- OFFSET, INDIRECT and unions need nothing more: the evaluator hands SUBTOTAL and AGGREGATE the reference they name, so
  they are cut like a written one (measured: SUBTOTAL receives `A1:A3` for `OFFSET(A1,0,0,3,1)`). #1196's item about
  them describes main before that; tests now pin it.

## Which rows are filtered

A filter matches the texts calculated with no row filtered, then the totals are calculated with its rows left out:
Excel applies a filter once and recalculates after, and a total in a filtered column cannot decide its own row.

- Reply (calculatedWorkbook, calculatedRange, calculationErrors): each sheet's active filter view
  (`filteredEngineSheetsOf`, core/filteredEngineSheets.ts).
- Card: the shown sheet's card filter (its hidden rows), other sheets' active views (`useShownCalculation`). The
  filter machinery (menus, slicers, saved views) keeps reading the unfiltered calculation (`useActiveCalculation`).
- CSV: the View's active filters. Excel: the written filter's rows, as filtered under a written AutoFilter and as hidden
  by hand where the file keeps none (beside a table), so the cached answers are what Excel calculates (`sheetsAsWritten`).

## Ground truth

IronCalc's `tables.xlsx` (saved by Excel): its sheets Hidden, filters, Functions Filters and Functions Hidden join
`tests/engine/fixtures/ironcalc-tables-excel.json` with the rows the file hides; every cached answer matches, and
showing the rows changes answers on each of them.

## Left out

- Reading an AutoFilter back from an opened xlsx (separate issue).
