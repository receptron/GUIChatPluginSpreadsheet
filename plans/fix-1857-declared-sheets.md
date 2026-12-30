# fix: open only the sheets a workbook's sheet list declares (#1857)

## Problem

SheetJS lists every `<sheet>` element in `xl/workbook.xml` as a sheet, including one inside an extension (`extLst`). Such a workbook opened with an extra sheet, and `worksheetParts`, which the table, rules, layout, style, protection, autofilter, pivot, scenario, slicer and data-table importers share, mapped it to a part too. A ghost named like a listed sheet makes SheetJS replace that sheet's cells.

## Approach

- `src/core/declaredSheets.ts`: `declaredSheetElements(markup)` — the `<sheet>` elements of the first `<sheets>` list; `onlyDeclaredSheets(workbook, declared)` — SheetJS's workbook cut to the declared sheets (their visibility entries kept, names scoped to a dropped sheet dropped), or a refusal when SheetJS's list does not start with the declared one or repeats a declared name after it. A workbook part with no sheet list is left as read.
- `worksheetParts` reads sheets through `declaredSheetElements`.
- The opener applies `onlyDeclaredSheets` to an .xlsx before anything else reads the workbook.

## Verification

`tests/core/test_declaredSheets.ts`: a workbook with an extension sheet opens without it; one whose extension sheet repeats a listed name is refused; `worksheetParts` ignores it; every .xlsx fixture opens as before; the pure function's cases.
