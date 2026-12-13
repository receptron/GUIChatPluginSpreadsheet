# Export OpenDocument (.ods) (#1748)

Part of #1724.

## Goal

A call's `export` takes `.ods` beside `.xlsx`, `.csv` and the JSON files, and the card gets an ODS
download beside Excel and CSV. The file holds the whole workbook:

- every sheet, the hidden ones marked hidden (an Excel "very hidden" sheet is hidden: ODS has no
  third state);
- each cell's calculated value, typed as LibreOffice types it: a number, text, TRUE/FALSE, a date
  or time when its format shows one, a percentage when its format is a percent, and an error as the
  formula `of:=#N/A` typed error, which is how LibreOffice writes an error constant;
- each formula Excel can store, written in OpenFormula and spelled as LibreOffice spells it;
- the number formats ODS can hold;
- merged cells, column widths, row heights, hidden rows and columns, and the defined names.

## Ground truth

- **Formulas.** LibreOffice 25.8.3.2 converts an .xlsx the plugin wrote to .ods, and its
  `table:formula` texts are recorded. `tests/tools/generate_ods_function_names.py` records how it
  spells each function the Excel download writes: `COM.MICROSOFT.` for Excel's newer functions,
  `LEGACY.` for the old distributions, a few renamed (`FORMULATEXT` is `FORMULA`), and `_xlfn.name`
  lower-cased for the ones it does not know. A second generator records LibreOffice's formulas for
  generated and hand-picked workbooks, and the tests require the writer's text to equal them.
- **The file.** odfpy 1.4.1 reads the written file back: the tables, each cell's value type and
  value, the formulas, the spans, the column and row styles, and the names. A generator records
  what odfpy reads from fixed workbooks, and the test compares it with what the writer gives.
- **The import.** The plugin's own .ods import reads the file back with the same formulas and
  calculated values, and with number formats that show each value as the original format does.
  This runs over the samples and over generated workbooks, as the .xlsx round trip does.

## Design

All of it lives outside `src/engine`.

- `src/core/odsFunctionNames.ts`: LibreOffice's spelling of each function it spells otherwise,
  taken from `tests/core/fixtures/ods/function-names.json`. A test pins the table to the fixture.
- `src/core/odsFormulaWrite.ts`: an Excel stored formula (`_xlfn.` prefixes and all) in OpenFormula:
  - parsed with the download's own parser (`excelFormulaParser.ts`), then printed:
    - references bracketed (`[.A1]`, `[$'My data'.A1:.B2]`, `[.A:.C]`, `[.1:.3]`, and
      `[$First.A1:$Last.A1]` across sheets);
    - `;` between arguments, `~` for a union, `!` for an intersection;
    - `{1;2|3;4}` for an array;
    - `TRUE()` and `FALSE()`;
    - a spill reference as `_xlfn.anchorarray([.A1])`, as LibreOffice writes one;
  - null when the formula holds something OpenFormula cannot say. The cell then keeps its value,
    as the .xlsx download does for a formula Excel lacks.
- `src/core/odsNumberStyle.ts`: an Excel number format code as an ODS number style, for the codes
  ODS holds:
  - General;
  - fixed and grouped decimals;
  - percentages;
  - scientific notation;
  - text (`@`);
  - dates and times built from y, m, d, h, m, s, AM/PM, the weekday, literal text and separators.
  Any other code (several sections, colours, elapsed `[h]`, fractions, currency locales) is left
  out: the cell is written in General, and the reply counts those cells.
- `src/core/odsContentWrite.ts`: content.xml from the SheetJS workbook the Excel download builds
  (`workbookForExcel`). Each cell is typed from its value and format. Each formula's answer is
  written beside it. An array formula is written with its matrix spans. A dynamic formula whose
  answer spills is written as a plain formula with its spilled cells left empty, so the plugin's
  import spills it again; LibreOffice, which has no dynamic arrays, shows the first value. The file
  also carries merges (spans and covered cells), column and row styles, the table styles that hide
  sheets, and named ranges and named expressions, each sheet's own inside its table.
- `src/vue/odsDownload.ts`: `odsFileBytes(sheets, options)`. SheetJS writes the package around it
  (mimetype first and stored, manifest, meta, styles), and `rewrittenPackage` (xlsxPackage.ts)
  puts the content in.
- `exportRequest.ts` / `exportTargets.ts` / `exportFiles.ts`: `.ods` as a whole-workbook format,
  like `.xlsx`.
- The reply's note for an .ods file names what it does not carry: styles, notes, conditional
  formats, data validation, protection, filters, tables, pivots, data tables, scenarios, and the
  number formats it left in General.
- The card: an ODS download button beside CSV, with its title in the 8 UI languages.

## Docs

`docs/import-export.md`: the export paragraph and "Files from a call". Also `exportSchema.ts`'s
description, and the README feature line on file formats.
