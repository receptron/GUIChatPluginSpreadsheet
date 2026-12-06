# fix #612: Download to Excel keeps types, formulas and formats

## Problem

The download wrote every cell as text: numbers, booleans and dates arrived in Excel as strings, and formulas as their text.

## Decisions

- **Pure decisions in their own files.** `src/vue/xlsxFormula.ts` decides whether Excel reads a formula as this engine does and how a file spells it; `src/vue/xlsxCells.ts` turns a calculated sheet into typed SheetJS cells. `excelDownload.ts` only calculates and hands over.
- **Two calculations.** `skipFormatting: true` gives raw values (numbers, booleans, error objects) and the spill areas; the formatted pass gives what the card shows, which decides when a number shows as a date.
- **Spill areas from the engine.** `CalculatedSheet.spills` (additive, only when something spilled) lists each spilled table with its anchor, so the anchor's formula is written over its whole range (`<f t="array" ref=…>` with `cm="1"`), as Excel's own files store a spill.
- **Every kept formula is a dynamic-array formula.** Excel 365 saves array-behaving formulas this way; writing all of them so keeps a formula that returns an array from being implicitly intersected on open.
- **Function names from formulon.** Excel's catalog and its `_xlfn` / `_xlfn._xlws` lists come from formulon (Apache-2.0, recorded in THIRD_PARTY_NOTICES), intersected with this engine's registry; a test keeps the lists inside the registry.
- **Non-Excel formulas are written as their answers.** Excel opens an unknown function as `#NAME?`, so a formula calling a Sheets or pandas-style function, a workbook function, LET/LAMBDA and their kin (which need `_xlpm.` / `_xleta.` spellings this does not write), a defined name, `@` or a trim reference is written as its value.
- **Errors.** The seven classic errors are written as error cells; `#SPILL!`, `#CALC!`, `#ERROR!` have no code SheetJS writes, so they are text.

## Verification

- Unit tests both ways, malformed cells included (`tests/vue/test_xlsxFormula.ts`, `tests/vue/test_xlsxCells.ts`, `tests/engine/test_spillAreas.ts`), with a SheetJS read-back of a written file.
- An independent reader (openpyxl) on a downloaded file: types, formats, cached values, `_xlfn` prefixes and spill ranges.
- The download driven once in headless Chromium from the demo.

## Left out

- Writing LET/LAMBDA with `_xlpm.` parameters, and GROUPBY/PIVOTBY with `_xleta.` arguments.
- Writing `@` and trim references in Excel's spelling.
