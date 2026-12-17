# feat: pivot Running Total In, Difference From, % Difference From (#1490)

Part of #1480. Finishes #1490: #1517 shipped the shares and date grouping; the engine side of the rest
landed in agentcalc (receptron/agentcalc#62, released in agentcalc 1.2.0). This is the plugin side the
decision comment on #1490 left waiting for that release.

## Ground truth

- Microsoft's "Show different calculations in PivotTable value fields" for the definitions; the numbers
  are the engine's (pandas 3.1.2 reference in agentcalc). The decision comment on #1490 fixes the blank
  and error cells.
- OOXML `CT_DataField`: `showDataAs` `runningTotal` | `difference` | `percentDiff`, `baseField` (the
  field's index in the cache), `baseItem` (the item's index among the field's items, or 1048828 for
  `(previous)` and 1048829 for `(next)`).

## Design

- Pin agentcalc 1.2.0 (exact), which reads `values[i].showAs` `runningTotalIn` | `differenceFrom` |
  `percentDifferenceFrom` with `baseField` (a row or column field) and `baseItem` (an item, `(previous)` or
  `(next)`; the two difference options only).
- Tool schema: `baseField` / `baseItem` on a value item; the description names the three options.
- Field editor (`pivotFieldMoves.ts`): a value field keeps its `baseField` / `baseItem` through moves and
  function changes. A move that takes a base field off both rows and columns is refused with a note, as a
  change that would leave the pivot undrawable already is (the engine cannot read such an entry).
- xlsx export: the three options are written as `runningTotal` / `difference` / `percentDiff` with the
  base field's index and the base item's index among its written items (or the previous / next
  constants). A base item the source does not hold has no index, so that pivot stays as its values.
- xlsx import: the same three read back, base item by index through the field's items to its shared
  item, or the previous / next constants. A base field off the axes or a base item that cannot be named
  makes the pivot one a pivot here lacks (kept as values, as other unsupported pivots are).
- The mapping rules sit in a pure file of their own (`src/core/pivotBaseXlsx.ts`), tested both ways.
- Docs: `docs/workbook-features.md`. SYSTEM_PROMPT is frozen; any guidance sentence goes on #1274.

## Out of scope

- % of Parent Row/Column Total, % Running Total In, Rank, Index; editing showAs in the field editor.
