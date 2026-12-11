# Opening an .xlsx keeps its defined names (#1525)

Part of #1522.

## Problem

Opening an .xlsx (`xlsx: {file}`) drops every defined name, and each formula that reads one is frozen to the value
Excel saved (`FormulaBlocker` "name" in `xlsxFormulaImport.ts`). The plugin's own Download writes names (#1272), so even
its own round trip loses them.

## Ground truth

- The round trip through the repo's writer (`workbookForExcel` / `xlsxBytes` → `xlsx: {file}`): the opened workbook
  holds the same names, the same formulas and the same calculated values.
- `tests/core/fixtures/xlsx/defined_names.xlsx`, saved by Excel (IronCalc): workbook names, a sheet's own name
  shadowing a workbook one, and one spelling defined on two sheets. Every formula must answer the value Excel cached.
- openpyxl (pinned through `uv run`) writing names of each kind, and reading the names back, compared with what the
  import keeps.

## Design

- New pure file `src/core/xlsxNameImport.ts`: the file's names (SheetJS `Workbook.Names`: `Name`, `Ref`, `Sheet`,
  `Comment`) as the sheets' `names` specs, and the names not kept with why.
  - Excel's built-in `_xlnm.` names stay out, as before.
  - A sheet's own name (`localSheetId`) goes on its sheet with `scope: "sheet"`; a workbook name goes on the sheet its
    definition first names, else the first sheet.
  - The definition is read with `importedFormula` (prefixes dropped, `ANCHORARRAY`/`SINGLE` as operators).
  - Not kept, each with its reason: one reading another workbook or an Excel table, one with relative references
    (Excel reads them from the cell using the name; a name here reads them as written), one holding only an error
    (Excel's handle for a slicer cache, or a deleted range), one the engine refuses (its own rules, `nameTableOf`),
    one on a sheet not opened, one past the cap, and one whose definition reads a name not kept (followed through).
  - Bounded: at most `MAX_XLSX_NAMES` names; the dependency walk visits each name once.
- `xlsxWorkbook.ts`: a formula is kept as its saved value only when it reads a name that was not kept.
- `xlsxImportNote.ts`: the sentence lists the names not kept with their reasons.

## Not in scope

Hyperlinks and print settings (`_xlnm.Print_Area`) are #1540.
