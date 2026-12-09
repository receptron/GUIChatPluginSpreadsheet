# Download to Excel writes tables and keeps structured references (#1168)

Part 2 of #1090. Part 1 (#1169) wrote each structured reference as the A1 reference it stands for, because the file
carried no tables.

## What changes

- Each usable table (`tableSetOf`) that Excel can hold is written as a table part, `xl/tables/tableN.xml`: `name`,
  `displayName`, `ref`, `totalsRowCount` (or `totalsRowShown="0"`), an `autoFilter` over the header and data rows,
  `tableColumns` named as the engine names the columns, and Excel's default style `TableStyleMedium2`. The sheet gets a
  relationship to it and `<tableParts>`; `[Content_Types].xml` gets the part's override.
- A totals row's formula cell is written as `totalsRowFunction="custom"` with its `<totalsRowFormula>`, a text cell as
  `totalsRowLabel`, as Excel writes them.
- A header cell is written as the text of its column name: Excel holds a table's headers as text (a number, a
  formula or a blank header becomes text, `Column1` for a blank one).
- A formula whose structured references all resolve keeps them, in Excel's stored spelling
  (`Sales[[#This Row],[Amount]]` for `[@Amount]`, the table name always written, `Sales[#Data]` for a bare `Sales`,
  `[[Unit Price]]` and `'` escapes for names with special characters). A reference that resolves to an error, or to a
  table that is not written, is still written as before (A1 or the error), and so is a formula whose structured form
  Excel's grammar check (the allowlist) would not keep.
- A table Excel cannot hold is not written as a part, and references to it stay A1: one meeting a merged block, a
  spill (a dynamic array or a multi-cell array formula) or a data table, or with a column name holding a control
  character or longer than Excel's limit.

## How

- `withStructuredReferences` takes an optional writer for a resolved reference (default: the A1 text, unchanged).
- The stored formula: each kept reference is swapped for a placeholder name the formula does not contain, the text
  goes through the existing parse / allowlist / print path with those names allowed, and the placeholders are put back.
- `rewrittenPackage` can add parts the written package does not have.

## Verification

- Old vs new differential of `withStructuredReferences` with the default writer over generated formulas and tables.
- Round trip: write, then read back with SheetJS (cells and formulas, the raw table parts), with the repo's own xlsx
  import (values kept; tables reported as dropped, see follow-up), and with independent readers (openpyxl through
  `uv run --with`, LibreOffice headless recalculation) outside the repo's dependencies.

## Follow-up (not here)

- Opening an .xlsx does not read table parts back yet (tables listed as dropped, their formulas kept as values).
