# Export OpenDocument (.ods) (#1748)

Part of #1724.

## Goal

A call's `export` takes `.ods` beside `.xlsx`, `.csv` and the JSON files, and the card gets an ODS
download beside Excel and CSV. The file holds the whole workbook:

- every sheet, the hidden ones marked hidden (an Excel "very hidden" sheet is hidden: ODS has no
  third state);
- each cell's calculated value, typed as LibreOffice types it: a number, text, TRUE/FALSE, a date
  or time when its format shows one, a percentage when its format is a percent; an error answer as
  text holding its code, as LibreOffice writes one, and an error constant as the formula `of:=#N/A`;
- each formula Excel can store, written in OpenFormula and spelled as LibreOffice spells it;
- the number formats ODS can hold;
- merged cells, column widths, row heights, hidden rows and columns, and the defined names.

## Ground truth

- **Formulas.** LibreOffice converts an .xlsx the plugin wrote to .ods, and its `table:formula`
  texts are recorded. `tests/tools/generate_ods_function_names.py` records how it spells each
  function the Excel download writes: `COM.MICROSOFT.` for Excel's newer functions, `LEGACY.` for
  the old distributions, a few renamed (`FORMULATEXT` is `FORMULA`), and `_xlfn.name` lower-cased
  for the ones it does not know. `tests/tools/generate_ods_export_fixtures.py` records its formulas
  for a workbook of each kind of formula, and the test requires the writer's text to equal them.
  The IronCalc fixtures' LibreOffice conversions were checked the same way while building.
- **The file.** The same generator records what odfpy 1.4.1 (through pandas `read_excel`) reads
  from the hand-made workbook's .ods, and what LibreOffice shows once it recalculates every formula
  on loading it. The test requires the writer to give that file byte for byte, odfpy's values to be
  the plugin's, and LibreOffice's to be the plugin's but where it lacks a function the reply names.
- **The import.** The plugin's own .ods import reads the file back with the same formulas and
  calculated values, and with number formats that show each value as the original format does.
  This runs over the samples, the hand-made workbook and generated workbooks, as the .xlsx round
  trip does.

## Design

All of it lives outside `src/engine`.

- `src/core/odsFunctionNames.ts`: LibreOffice's spelling of each function it spells otherwise,
  taken from `tests/core/fixtures/ods/function-names.json`. A test pins the table to the fixture.
- `src/vue/formulaPrinter.ts`: the .xlsx download's formula printer made generic over a dialect;
  `excelFormulaPrinter.ts` is its Excel dialect, proved unchanged against the old printer over
  generated formulas.
- `src/core/odsFormulaWrite.ts`: an Excel stored formula in OpenFormula, through the ODS dialect:
  bracketed references (`[.A1]`, `[$'My data'.A1:.B2]`, 3-D spans), `;` between arguments, `~` for
  a union, `!` for an intersection, `{1;2|3;4}` arrays, `TRUE()`, and a spill as
  `_xlfn.anchorarray([.A1])`. Null when OpenFormula cannot say a part of it (a name of another
  sheet, a spill of a range): the cell keeps its value and the reply names it. It also says which
  functions LibreOffice lacks, and whether implicit intersection would read the formula otherwise.
- `src/core/odsNumberStyle.ts`: an Excel number format code as an ODS number style (fixed and
  grouped decimals, percentages, scientific, text, dates and times with literal text). Any other
  code is written in General, and the reply counts those cells.
- `src/core/odsCells.ts`, `odsTableWrite.ts`, `odsWorkbookWrite.ts`, `odsXml.ts`: each cell, each
  table, and content.xml with its styles and names. A formula gets matrix spans when it is a CSE
  array formula, when it spills (over its spill), when its spill is blocked (one cell: ODS has no
  `#SPILL!`), or when implicit intersection would read it otherwise (one cell); otherwise it is a
  plain formula, which LibreOffice and the import both read with implicit intersection. An element
  spanning a merge or a matrix is never written as a repeated run.
- `src/core/storedZip.ts`: the package as a stored zip, mimetype first, as ODF requires; SheetJS's
  zip writer sorts its entries.
- `src/core/odsShortfall.ts`: the reply's sentence on what the file could not keep.
- `src/vue/odsDownload.ts`: `odsFile(sheets, options)` from `workbookForExcel`, and the card's
  download.
- `exportRequest.ts` / `exportTargets.ts` / `exportFiles.ts` / `exportNote.ts`: `.ods` as a
  whole-workbook format, like `.xlsx`, with the shortfall after the file's note.
- The card: an ODS download button after CSV, with its title in the 8 UI languages.

## Docs

`docs/import-export.md`: a "Download as OpenDocument (.ods)" section and "Files from a call". Also
`exportSchema.ts`'s description, and the README feature line on file formats.
