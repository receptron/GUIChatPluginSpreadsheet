# Sheet names in references match without case (#485)

## Problem

A reference's sheet name is matched to a sheet by exact spelling. With a sheet named `Data`,
`=data!A1` is `#REF!`, `=SUM(data!A1:A2)` is 0 and `=INDIRECT("data!A1")` is `#REF!`. Excel
matches sheet names without case.

## Rule

One pure function, `src/engine/sheetNames.ts`:

- `sameSheetName(a, b)`: whether two names name the same sheet, compared without case.
- `sheetNameMatching(names, written)`: the sheet `written` names. The sheet spelled exactly so
  wins; otherwise the first, in workbook order, equal without case; null for none.

Two sheets whose names differ only in case cannot exist in Excel. Here a reference spelled as one
of them reaches that one; any other spelling reaches the first of them in workbook order.

## Where it applies

Every place a written sheet name is turned into a sheet:

- `engine/calculator.ts`: cell and range references, INDIRECT and OFFSET (through
  `resolveSheetData`), whole-column and whole-row extents (`extentOf`), and the as-written source
  (`sourceSheetOf`, used by ISBLANK-style emptiness and the formula of a cell).
- `engine/subtotalRanges.ts`: `namesCell`, so SUBTOTAL still sees its own cell.
- `engine/sheetPreparation.ts`: the date-format source.
- `core/workbookCells.ts` (`sheetIndex`: explain, goal seek, dependents' asked cells),
  `core/dependentCells.ts`, `core/rangeValues.ts`, `core/errorOrigins.ts` and the cell names the
  explanation writes, which spell the sheet as the workbook does (`core/explainCells.ts`).

Circular-loop detection keys cells by the sheet actually opened, so it follows once the
reference reaches the sheet.

## Verification

- Tests, including a generated property: any case variant of an existing sheet name resolves to
  the same values as the exact name.
- A differential against main over generated workbooks whose references use exact case: no
  change.
