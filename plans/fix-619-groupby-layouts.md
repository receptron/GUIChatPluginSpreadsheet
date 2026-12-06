# fix: GROUPBY layouts as Excel recorded them (#619, GROUPBY part)

## Problem

Excel's recorded GROUPBY answers (formulon's oracle) differ from the engine in four ways:
- several key columns with total_depth left out: Excel gives a grand total alone; the engine added subtotals;
- field_headers left out over a header row: Excel reads the row and hides it; the engine showed it;
- sort_order `{-2}` over two keys: Excel keeps the keys a hierarchy (first ascending, second descending within it); the engine sorted by the second key alone; `{1,-3}` (a value column beside a key) is `#VALUE!` in Excel;
- a field_headers cell that is blank or an error, field_relationship 0 written out, and a function name that names no function (`#NAME?` in Excel, `#VALUE!` in the engine).

## Change

- `tests/engine/fixtures/groupby-pivotby-excel.json`: every recorded case whose formula calls GROUPBY or PIVOTBY; `test_groupByExcel.ts` runs them all, with a list of cases not yet matching that may only shrink.
- `groupOrder.ts` (pure): the sort plan and order, following formulon's `plan_group_sort` / `order_groups` (credited in `THIRD_PARTY_NOTICES`).
- `group-by-math.ts`: `hasHeaderRow` (Excel's detection), GROUPBY ordered through the plan; default total_depth 1 in `group-by.ts`.
- PIVOTBY's layouts (several value columns, subtotals, field-name header rows) are a separate PR.

## Not in scope

- Text Excel groups as one (`ß`/`ss`, half- and full-width kana and Latin): the engine's text comparison, shared with UNIQUE.
- GROUPBY's field_relationship 1 (a flat table) stays `#VALUE!`; no recorded case covers it.

## Verification

`npx tsx --test tests/engine/test_groupByExcel.ts` lists each recorded case; the count of matching cases before and after is in the PR.
