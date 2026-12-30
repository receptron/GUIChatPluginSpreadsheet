# fix: refuse a workbook naming sheets outside its sheet list (#1857)

## Problem

SheetJS lists every `<sheet>` element in `xl/workbook.xml` as a sheet, including one inside an extension (`extLst`). Such a workbook opened with an extra sheet, and `worksheetParts`, which the table, rules, layout, style, protection, autofilter, pivot, scenario, slicer and data-table importers share, mapped it to a part too. A ghost named like a listed sheet makes SheetJS replace that sheet's cells.

## Approach

Refuse, do not trim: once SheetJS has read an extra `<sheet>`, what it read for the others cannot be trusted (one with no relationship makes it fall back to numbered parts, swapping the listed sheets' cells; one named like a listed sheet replaces that sheet's cells), and matching SheetJS's decoded names against the markup's is its own source of disagreement.

- `src/core/declaredSheets.ts`: `declaredSheetElements(markup)` — the `<sheet>` elements of the first `<sheets>` list; `sheetListProblem(markup, listedBySheetJs)` — refused unless the list's count equals both the count of `<sheet>` elements anywhere in the part and the count SheetJS listed. A part with no sheet list is left to SheetJS.
- The opener checks an .xlsx with it before anything else reads the workbook.
- `worksheetParts` reads sheets through `declaredSheetElements`.

A genuine workbook carrying a `<sheet>`-named element in an extension would now be refused; no workbook in the fixtures does.

## Verification

`tests/core/test_declaredSheets.ts`: a workbook with an extension sheet is refused, however written (named like a listed sheet, no relationship); a list SheetJS reads otherwise is refused; escaped listed names still open; `worksheetParts` ignores an extension sheet; no .xlsx fixture meets the refusal; the pure function's cases.
