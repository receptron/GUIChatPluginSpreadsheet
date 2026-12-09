# feat: protect cells and sheets from edits (#1106)

Part of #1114.

## Model (Excel's)

- A sheet takes an optional `protection` beside `name` and `data`: `true`, or `{"unlocked": ["B1:B3", "D2"]}`.
  Present and not `false` means the sheet is protected.
- On a protected sheet every cell is locked, except those inside an `unlocked` range — Excel's "cells are
  locked by default; unlock the input cells, then protect the sheet". A Google Sheets protected sheet with
  "except certain cells" maps onto the same data.
- A range is A1 on the sheet itself (`B2:B9`, `B:B`, `D4`), read by the conditional formats' `readArea`.
  A range that cannot be read is left out and named in the reply; the sheet stays protected (a typo locks
  an input cell, it never unprotects the sheet).

## The rule

`mayEditCell(protection, row, col)` in its own file (`src/core/editableCell.ts`): true when the sheet is not
protected or the cell lies inside an unlocked area. Pure, tested both ways with generated inputs.

## View

- Clicking a locked cell on a protected sheet still selects it and shows its value and formula (Excel lets
  you select locked cells and shows the formula), but the editor bar is read-only: inputs disabled, no
  Update button, and a visible reason. Saving re-checks the rule against the data at save time.
- The raw JSON editor stays unrestricted: it is the workbook itself, and editing `protection` there is
  how a person unprotects a sheet (Excel's Unprotect Sheet without a password).

## Agent

Tool writes are not restricted: protection is for the person in the View, not a security boundary
(Excel's own sheet protection without a password is not one either). The reply names unreadable parts.

## Excel download

- Each protected sheet gets `<sheetProtection sheet="1" objects="1" scenarios="1"/>` (SheetJS `!protect`),
  no password.
- Each unlocked cell gets a cell format with `<protection locked="0"/>` through the cell-style patch
  (xlsxStyles.ts), a blank one written as a styled blank. The cells written are capped per sheet; the
  reply says when an unlocked range passes the cap.

## Left for later

- Reading protection back from an imported .xlsx (the xlsx import is a separate PR).
- Edit paths added by open sibling PRs (validation dropdowns and checkboxes, undo) gate on `mayEditCell`
  once both are on main.
