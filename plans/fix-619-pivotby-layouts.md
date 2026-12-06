# fix: PIVOTBY layouts as Excel recorded them (#619, PIVOTBY part)

## Problem

Excel's recorded PIVOTBY answers (formulon's oracle, `tests/engine/fixtures/groupby-pivotby-excel.json`) differ from the engine:
- several value columns: Excel lays them side by side under each column key, the Total column keeping its headers with blank cells; the engine answered `#VALUE!`;
- row_total_depth 2: Excel adds a subtotal row per first key, and the grand total says `Grand Total`; the engine answered `#VALUE!`;
- field_headers 2 and 3: Excel shows a row naming the column fields, the column keys, then a row naming the row fields and the value columns; the engine showed none;
- relative_to 0 written out is read by Excel; a field_headers cell holding an error answers that error.

## Change

- `pivotLayout.ts` (pure, new): PIVOTBY's layout, following formulon's `render_pivotby_output` (credited in `THIRD_PARTY_NOTICES`).
- `group-by-math.ts`: `axisNodes` (formulon's `plan_axis_slots`: groups and subtotal nodes in output order) and `orderedGroups` (the sort plan applied to groups), shared by GROUPBY and PIVOTBY; GROUPBY's own subtotal walk and PIVOTBY's old sort are removed.
- `group-by.ts`: PIVOTBY reads its sort orders through `groupSortPlan`, total depths up to the axis's key columns, field labels, relative_to 0.

GROUPBY's answers are unchanged except one case: with total_depth 2 or more and three or more keys, a group that sorted last for an error in its key now sits with the groups sharing its key prefix, as formulon's `plan_axis_slots` blocks every level.

## Not in scope

- relative_to 1–4 stay `#VALUE!`; no recorded case covers them.
- Collation (text Excel groups as one) and the CORREL last digit, as in the GROUPBY part.

## Verification

`npx tsx --test tests/engine/test_groupByExcel.ts` runs every recorded case; the count before and after is in the PR. GROUPBY's refactor was compared against the previous code over generated inputs (scratch harness, not kept); its property is kept as `axisNodes` tests in `tests/engine/test_pivotLayout.ts`.
