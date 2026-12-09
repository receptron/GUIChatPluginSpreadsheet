# Open .ods and .xls workbooks (#1244)

Part of #1114. `xlsx: { file }` opens .xlsx/.xlsm only. SheetJS (already the import's parser, a
devDependency bundled into the build) also reads OpenDocument (.ods) and Excel 97-2003 (.xls), so no new
dependency is needed. Two PRs, because each format can be reverted on its own: ODS first, then XLS.

## What SheetJS gives as-is, and what it gets wrong (measured on LibreOffice-written files)

ODS:
- Values, booleans, dates, percentages, merges and notes are read.
- Formulas: its OpenFormula conversion (`ods_to_csf_formula`) is a text replace over the whole formula. It
  leaves a reference to another sheet bracketed (`[$Budget.B4]` → `[Budget.B4]`, which the import then
  keeps as a saved value) and an absolute one (`[.$A$1]`) unconverted, and it turns `;` and `|` inside
  string literals into `,` and `;`.
- Hidden sheets are not read (ODS keeps visibility in the table's automatic style).
- Some ODS number styles (currency, conditional) come back with no format.
- `bookFiles` gives no part list, so the dropped-feature report finds nothing.
- Sheet names stay XML-escaped (`O&apos;Brien`); text loses spaces at either end; a formula cell whose
  answer is empty text is dropped; array-formula ranges of earlier sheets leak onto later ones (its list is
  not reset per table), turning their cells into parts of a spill; dates count from Excel's 1900 epoch with
  its leap-year bug, a day off from LibreOffice before 1900-03-01.

XLS: formulas come from the stored tokens, so they are exact; number formats, hidden sheets, defined names
and the 1904 date system are read. Features the file holds but a workbook here cannot keep are only in the
BIFF records of the `Workbook` stream.

## ODS (this PR)

- `paths.ts`: `.ods` is an openable workbook.
- `odsFormula.ts` (pure): an OpenFormula (`of:=`) formula written in Excel's A1 syntax, token by token:
  string literals and error literals copied as they are, `;` → `,` and `|` → `;` outside them, `~` → `,`,
  `!` → ` `, bracketed references (`[.A1]`, `[.$A$1:.B2]`, `[$'My sheet'.A1]`, `[.A:.C]`, `[.1:.3]`,
  3D `[$S1.A1:$S2.B2]`) → `A1`, `$A$1:B2`, `'My sheet'!A1`, …; `COM.MICROSOFT.` and `LEGACY.` prefixes
  dropped; `msoxl:=` formulas are Excel syntax already. A reference to another file, a `#REF!` reference or
  anything else it cannot read answers null.
- `odsContent.ts` (pure): from `content.xml`, each table's name, whether its style hides it, and the
  formula text at each cell, placed the way SheetJS places cells (rows and columns repeated, covered cells).
- `odsWorkbook.ts` (pure): the SheetJS workbook with each formula replaced by the converted one (or removed,
  leaving the saved value, when it cannot be read, counted for the reply), hidden sheets marked, sheet
  names decoded, text and dates taken from `content.xml` (`odsCellText.ts`, `odsDate.ts`), array ranges
  taken from each sheet's own cells, and formula cells SheetJS dropped put back.
- Function names OpenFormula spells otherwise (FORMULA, FDIST, FINV, SKEWP) are written as Excel's; found by
  saving every registered function through LibreOffice.
- `odsDropped.ts` (pure): features found by part names (`Pictures/`, Basic modules, chart objects in the
  manifest) and by `content.xml` markup (notes, merged cells, conditional formats, validation,
  protection, pivot tables, links to other files).
- `xlsxImport.ts`: the format follows the file's extension; a .ods is checked as a zip package like an
  .xlsx, then fixed up as above. Messages name the format (".ods workbook").
- The reply adds what ODS loses: formulas that could not be read, number formats without an Excel form.

## XLS (next PR)

- `.xls` must be an OLE compound file (`D0 CF 11 E0 …`); .xls files that are HTML or XML exports are refused
  with a sentence saying so. No unpacked-size check: the format is not compressed.
- `xlsDropped.ts` (pure): a walk over the BIFF records of the `Workbook` stream for features not kept
  (merged cells, notes, conditional formats, validation, protection, charts and pictures via OBJ records,
  pivot tables, external workbooks via SUPBOOK) and the `_VBA_PROJECT_CUR` storage for macros.

## Tests

- Rules both ways in `tests/core/test_ods*.ts`: normal inputs and malformed ones (unterminated brackets and
  strings, empty, unknown prefixes, huge repeat counts).
- LibreOffice-written files (external ground truth) as fixtures: opened as .ods and as the .xlsx LibreOffice
  writes from the same book, the sheets must match cell for cell, formulas included.
- Generated formulas: a book of generated Excel formulas saved as .ods by LibreOffice, read back through the
  converter, must give the formulas LibreOffice itself writes when it saves the same book as .xlsx.
- Excel-saved fixtures (IronCalc) saved as .ods by LibreOffice recalculate to what the .xlsx does.
- Generated pairs: formulas built in both spellings at once, seeded, checked in `test_odsFormula.ts`.
