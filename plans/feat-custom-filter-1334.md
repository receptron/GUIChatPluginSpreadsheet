# feat: filter views hold a condition, as Excel's custom filters do (#1334)

Part of #1108. Follow-up of #1326 / #1336.

## Goal

A filter view's column filter may hold a condition beside its kept texts, so an opened .xlsx reads Excel's
`<customFilters>` (a sheet's AutoFilter and a table's own filter), and the Excel download writes the condition back.

## Model

- Stored form: `{ "column": "A", "condition": { "operator": ">", "value": "20", "and": { "operator": "<", "value": "50" } }, "values": [""] }`.
  `and` or `or` holds an optional second test. Operators `= <> < <= > >=`. `values` stays optional beside a condition.
- A row shows in a column when its text is one of `values` **or** it meets the condition. The kept texts are what lets
  an opened file's rows below the filter's range (blank there) keep showing, as Excel's filter leaves them alone.
- Matching (pure, `src/core/filterCondition.ts`), as Excel's custom AutoFilter, checked against Formulon's
  Excel-saved `auto_filter_kinds.xlsx`:
  - a criterion that reads as a number compares with number cells only; any other cell meets only `<>`;
  - a text criterion compares with text cells only, case ignored (`compareText`); on `=`/`<>` `*` and `?` are
    wildcards (`~` escapes);
  - a blank cell or an empty text meets `=` with an empty or all-space criterion (Excel's "non blanks" is `<> " "`),
    fails every ordering comparison, and meets `<>` otherwise;
  - a logical or an error meets only `<>`;
  - two tests join with `and` or `or`.

## Plumbing

- `filterViews.ts`: read / store the condition; `filterViewRows.ts`: rows rule takes the calculated values.
- Callers pass the values grid (calculated with no display formatting) only where a filter holds a condition.
- `filterTextForms.ts` carries the condition; `filterViewShift.ts` already moves the whole entry (test added).
- Import: `xlsxAutoFilterMarkup.ts` reads `<customFilters>`; `xlsxAutoFilterRows.ts` keeps, beside the condition,
  the texts of the rows the file shows that fail it.
- Download: `xlsxAutoFilter.ts` writes `<customFilters>` (and `and="1"`), the hidden rows by the same rule.
- View: picking a view with a condition sets the card's hidden texts from it (a text hides when no row showing it is
  kept); the column remembers the condition until edited by hand, so saving or downloading writes the condition.
  No condition editor in the filter menu: filed as a follow-up.
- Reply: the schema describes `condition`; the note on unread filters no longer names custom filters.

## Not expressed

- Top 10 (`<top10>`) and dynamic filters (`<dynamicFilter>`): relative to the column's values or today; a frozen
  comparison would change what they mean on the next edit, so they stay reported as not read.

## Verify

- `tests/core/test_filterCondition.ts`: exhaustive cases and generated inputs against a simple reference.
- `auto_filter_kinds.xlsx`: every custom-filter sheet opens as the active view showing the rows Excel shows.
- `tables.xlsx`: Table4's `> 20` filter is read, but `filters!B8` and `filters!B10` stay in `KNOWN_DIFFERENCES`.
  Row 6 (45) meets `> 20`, yet the file hides it: a stale filter. Excel counts every hidden row inside a filtered
  range as filtered, so SUBTOTAL skips it; here it stays hidden by hand and is counted. That is a separate rule,
  left to a follow-up issue.
- Round trip: a condition view downloaded and opened again reads back the same view and rows.
