# fix: a pivot over a source with no data rows (#1279)

Part of #680.

## Problem

A pivot whose source holds only its header row (or a header and blank rows, which TRIMRANGE drops)
draws the PIVOTBY / GROUPBY answer for zero rows: `#N/A` value cells and `#N/A` column headers, or
`#VALUE!` with several row fields and column fields. A report filter that keeps no row draws `#VALUE!`.
GETPIVOTDATA over the same pivot answers `#REF!`.

## Decision

Option 1 of the issue (the recommended one, taken without an Excel recording): draw what Excel's
PivotTable draws for no rows — the field headers and an empty grand total, no error — and keep
GETPIVOTDATA's `#REF!` for the items that are not there. Excel was not checked.

PIVOTBY and GROUPBY keep their current answers: Microsoft's pages for them do not say what zero rows give.

## Rule

`src/engine/pivotEmptyShell.ts` (pure): the shell an empty pivot draws, from its row, column and value
fields — the column-header rows with a grand total column per value field, the row naming the fields,
and the grand total row with blank values. Fields are named as the source's header spells them, and totals are labelled as the drawn tables label them.

`pivotFormula` draws the shell when the source's header names every field and no row is kept (no data
row, or no row every report filter keeps); otherwise the formula draws what it drew before. A source
without a header row still draws its error.

## Paths that see it

- drawing / refresh: the anchor formula (pivotAnchors.ts → pivotFormula).
- the .xlsx download: writes the drawn values (excelDownload.ts), so the shell.
- the reply's pivot problems: an anchor that calculated to `#N/A` was reported as a problem; the shell is not.
- GETPIVOTDATA: reads the source itself and already answers `#REF!`.

## Tests

- `tests/engine/test_pivotEmptyShell.ts`: the shell for each layout, and inputs that are not shells.
- `tests/engine/test_pivotTableProperty.ts`: the generator also makes header-only, header-plus-blank
  and empty sources; a drawn table over zero rows equals the shell, and every value cell still equals
  GETPIVOTDATA with its labels. The seed is printed.
- an Excel download test for a header-only pivot.
