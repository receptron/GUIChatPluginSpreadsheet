# Pivot report filters (#1180, part 3)

Part of #1180 (Part of #1114). Excel's PivotTable takes report filter fields ("Filters" in the field
list): a field whose chosen items decide which source rows the whole pivot counts, shown above the
table. A pivot here gains them as an optional `filters` list.

## Vocabulary

```json
"filters": [{ "field": "Region", "items": ["East", "West"] }, { "field": "Year" }]
```

- `field`: a field of the source's header (matched without case), not one of the pivot's row or column
  fields (Excel puts a field in one area only).
- `items` (optional): the items kept, as the cells hold them (text, numbers, TRUE / FALSE), matched as
  XMATCH matches (without case for text). Left out, every item is kept and the filter only shows.

## Drawing

The anchor is the top-left of the whole report: one row per filter, `field | label`, then a blank
row, then the table as before. The label is Excel's: the item when one is kept, `(複数のアイテム)` when
several, `(すべて)` when all — in ja-JP, as the engine writes its other pivot labels (`合計`, `総計`,
groupByLabels.ts). The table itself is PIVOTBY's / GROUPBY's with `filter_array` keeping the source
rows whose every filter field holds a kept item. Filter rows are padded to the table's width with blanks.

When no source row is kept, PIVOTBY answers `#VALUE!` (its rule for a filter_array that keeps none),
and the reply names the pivot as drawing `#VALUE!`. Excel cannot reach this state from its filter
dropdown; an agent can, and an error says more than an empty table.

## GETPIVOTDATA under filters

The value is the field's function over the source rows the filters keep and the pairs select, so it is
the number the pivot shows. A filter field may be given as a pair only when its filter keeps exactly
one item and the pair names it, as Excel accepts a page field set to one item; otherwise `#REF!`.

## Pieces

- `src/engine/pivotTables.ts`: reads `filters`.
- `src/engine/pivotFilters.ts` (pure): the filter_array expression, the filter rows' labels.
- `src/engine/pivotFormula.ts`: passes filter_array and draws the filter rows above the table.
- `src/engine/functions/getPivotDataMath.ts`: filter fields in pairs and the kept rows.
- `src/core/pivotProblems.ts`: a filter field the header lacks is named like any other field.
- Tool schema, README.

## Verification

- Property: for generated sources, pivots and filters, the table under the filter rows equals the
  pivot drawn without filters over the source with the filtered-out rows removed, and GETPIVOTDATA reads
  every value cell it draws.
- Unit cases: reading (bad entries named), labels, a filter field given as a pair.
