# Open an .xlsx file as a workbook (#1081)

## Goal

A tool call can name an Excel file in the workspace (`"xlsx": {"file": "artifacts/…/book.xlsx"}`) and the
plugin opens it as the workbook: every sheet in order, with values, formulas and number formats, so the
user's formulas keep recalculating and `explain`, `profile` and the rest run on it. `sheets` may be given as
well; they are added after the opened ones.

## Dependency

SheetJS (`xlsx`), already bundled for Download to Excel, reads the file. No new dependency. Core loads it
with a dynamic `import()` only when a call opens a file, so a call that does not pay nothing for it.

## Shape

- `xlsx: { file }` at the top level of the arguments (a workbook is several sheets), reusing the `{ file }`
  shape and the `files.artifacts` reading of the CSV import (#1082). The file must be a `.xlsx` or `.xlsm`
  under `artifacts/`, read with `readBytes`.
- Limits as the CSV import: the file at most a fixed number of megabytes; each sheet keeps the leading rows
  that fit in the same cell budget, and the reply says when one was cut.

## Conversion (pure functions, own files)

- `src/core/xlsxFormulaImport.ts`: a formula as the file stores it → as the engine reads it. Token-aware
  (never inside a string literal): `_xlfn.` / `_xlws.` / `_xlpm.` / `_xleta.` prefixes dropped,
  `ANCHORARRAY(ref)` → `ref#`, `SINGLE(ref)` → `@ref`. Also says why a formula cannot be kept: a reference
  to another workbook (`[1]Sheet!A1`), a table's structured reference (`Table1[Col]`), or a defined name.
- `src/core/xlsxCellImport.ts`: one stored cell → a cell. Numbers with their format (dates are numbers with
  a date format, as in Excel), booleans, errors as their literal (`=#N/A`), text kept as text: text the
  engine would read as a number, a date or a formula is written as `="…"` so it stays the same text.
  A formula the engine cannot hold is kept as the value Excel saved for it.
- `src/core/xlsxWorkbook.ts`: SheetJS workbook → sheets and a report. Sheet names and order; chart sheets
  left out; shared formulas arrive expanded by SheetJS; a dynamic array keeps its formula at the anchor and
  its spilled cells are left empty for the engine to spill into; a legacy (Ctrl+Shift+Enter) array formula
  over several cells is kept at its top-left cell. 1904 date system: date-formatted numbers shifted to 1900.
- `src/core/xlsxDropped.ts`: what the file holds that a workbook here cannot (charts, pivot tables, images,
  comments, macros, tables, external links, merged cells, conditional formats, data validation, hidden
  sheets, defined names), from the package's part names and sheet markup.
- `src/core/xlsxImport.ts`: reads the file, checks the limits, parses it (a file SheetJS cannot read is
  refused with a sentence naming it) and writes the reply's sentences.

Defined names (#1080) have not landed: a formula that uses one keeps its saved value and the reply names
them. Follow-up: keep the names once #1080 lands.

## Tests (both directions)

- Formula translation: prefixes, nested prefixes, prefixes inside text left alone, ANCHORARRAY/SINGLE,
  blocked formulas; generated formulas: translating a stored formula our export wrote gives back the formula.
- Cells: every type, protected text, errors, formats.
- Workbook: empty workbook, chart sheet, hidden sheet, huge sheet cut to the budget, corrupt file, 1904.
- Round trip: workbooks → our xlsx export → import → same formulas and calculated values.
- Ground truth: the IronCalc workbooks Excel saved (formulon's `tests/oracle/external/ironcalc`), opened and
  recalculated, compared cell by cell with the values Excel cached in the file. Run from the local oracle
  copy (not vendored); the agreement is reported in the PR, and a small set of Excel-saved workbooks built
  in the test pins the import itself.
- Mutation check of the conversion rules.

## Follow-ups found on the way

- #1133: a formula saved without the dynamic-array flag is a legacy formula; Excel applies implicit intersection
  to it (and spreads a legacy CSE array over its whole range). Kept as written here, so it can spill.
- #1132: a blank cell on another sheet does not compare equal to `""` (engine defect, seen in an Excel template).

## Not in scope

An import control in the View; keeping styles, charts, comments; the names of #1080.
