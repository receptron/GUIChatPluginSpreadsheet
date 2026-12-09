# Open .ods and .xls workbooks (#1244)

Part of #1114. `xlsx: { file }` opens .xlsx/.xlsm only. SheetJS (already the import's parser, a
devDependency bundled into the build) also reads OpenDocument (.ods) and Excel 97-2003 (.xls), so no new
dependency is needed. Two PRs, because each format can be reverted on its own: ODS first (#1285), then XLS.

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

## XLS (this PR)

What LibreOffice-written and Excel-written .xls files show: SheetJS reads BIFF8 cells, formulas (from their
tokens), number formats, hidden sheets, defined names and the 1904 date system as the .xlsx import needs them.
But its .xls reader trusts every count and length in the file, so a small crafted file can make it run for
hours or exhaust memory, found by reading its source and confirmed by timing crafted files:
- its OLE (compound file) reader follows a sector chain that loops without end, and builds the storage paths
  in time growing with the square of the entries;
- the summary-information streams declare a property count it loops over, read past the stream;
- a shared formula whose tokens point at another shared formula is expanded again at each point, so a chain of
  them grows exponentially; every formula cell scans every array formula of its sheet;
- record fields such as a merged-cell count, a palette count, a hyperlink's `../` count, a reference list in
  a formula's extra data, or a string's length are looped over past the record.

So SheetJS is never given the file. The import reads it first:
- `cfbStreams.ts` (pure): the OLE container read with every chain bounded by the number of sectors and cycles
  refused; only the root storage's entries are looked at (their names, and the `Workbook` stream's bytes).
- `biffRecords.ts` (pure): the `Workbook` stream walked record by record, each record with the CONTINUE
  records SheetJS joins to it.
- `xlsFormulaTokens.ts` (pure): a formula's tokens walked exactly as SheetJS walks them, and its extra data.
- `xlsStream.ts` (pure): checks the records SheetJS will read and returns the stream SheetJS is given, in which
  every record outside a list of those the import needs (cells, formulas, strings, formats, sheets, names,
  external references, row and column records) is renamed to a type SheetJS skips, so offsets stay valid. A
  record the import needs is checked: its strings fit in it, one shared-string table, a reference token
  (`PtgExp`) only where Excel writes one (first in a cell formula), reference lists that fit, and per sheet a
  bound on array formulas times formula records. A file failing a check is refused as damaged. The per-record
  checks live in `xlsRecordChecks.ts`. SheetJS looks each character of a string up among its record's
  CONTINUE boundaries, so the stream also has a bound on each record's bytes times its CONTINUE records, set to
  what a workbook of the largest size Excel could write reaches. Cell formulas of the Excel 3 and 4 record
  kinds (which some writers still use) and add-in function names (EXTERNNAME) are kept, found by comparing the
  import of the whole file with the import of the checked stream over Apache POI's .xls test files. A
  password-protected workbook (FILEPASS) is refused. SheetJS steps through every column a ColInfo record
  covers, so a sheet's ColInfo records may cover at most a sheet's columns together.
  SheetJS copies all sheet references read so far at each ExternSheet record, so a workbook may hold at most
  a few of them (Excel writes one).
- `xlsContainer.ts` (pure): whether a file named .xls is a compound file, a web page or XML file, or a zip
  package, each with its own sentence. `xlsImport.ts` (pure) ties the container, the stream and the dropped
  features together for `xlsxImport.ts`.
- SheetJS reads the checked `Workbook` stream directly (its raw-BIFF path), so its OLE and property readers
  never run.
- `.xls` must be an OLE compound file (`D0 CF 11 E0 …`) holding a BIFF8 (Excel 97-2003) `Workbook` stream;
  .xls files that are HTML or XML exports are refused with a sentence saying so, as are Excel 95 and older
  files. No unpacked-size check: the format is not compressed.
- `xlsDropped.ts` (pure): from the same records, the features not kept (merged cells, notes, conditional
  formats, validation, sheet protection, charts, pictures and other drawing objects, pivot tables, external
  workbooks via SUPBOOK, Excel 4 macro sheets) and the `_VBA_PROJECT_CUR` and `_SX_DB_CUR` storages. The
  wording and order follow the .xlsx list, with "shapes and form controls" for drawing objects.

## Tests

- Rules both ways in `tests/core/test_ods*.ts`: normal inputs and malformed ones (unterminated brackets and
  strings, empty, unknown prefixes, huge repeat counts).
- LibreOffice-written files (external ground truth) as fixtures: opened as .ods and as the .xlsx LibreOffice
  writes from the same book, the sheets must match cell for cell, formulas included.
- Generated formulas: a book of generated Excel formulas saved as .ods by LibreOffice, read back through the
  converter, must give the formulas LibreOffice itself writes when it saves the same book as .xlsx.
- Excel-saved fixtures (IronCalc) saved as .ods by LibreOffice recalculate to what the .xlsx does.
- Generated pairs: formulas built in both spellings at once, seeded, checked in `test_odsFormula.ts`.
- XLS: LibreOffice-written .xls fixtures (IronCalc workbooks converted, and books made with each feature) must
  read as their .xlsx counterparts do; the OLE reader must give the bytes SheetJS's own reader gives on real
  and generated containers; the token walk must find the tokens SheetJS's own parser finds on generated
  formulas; each crafted file above must be refused or read within a time asserted on the clock.
