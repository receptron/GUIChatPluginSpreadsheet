# feat: write defined names into the .xlsx download (#1080 part 2)

Issue: #1272. Part of #1080 (part 1: #1153).

## Goal

A workbook with defined names downloads as an .xlsx whose names Excel shows in Name Manager, and whose cells that use them
keep their formulas instead of being written as answers.

## Approach

- `src/vue/xlsxNames.ts` (pure): the names a workbook writes. For each sheet's stored names (through `nameSpecsOf`), the engine's
  verdict on each (`definedNameProblems`, circular names) decides whether it is written; a definition written as a formula goes
  through `excelStoredFormula` (Excel's grammar, the allowlist, the printer) with its sheetless references put on the holding sheet,
  a constant is written as Excel stores a constant name. Out: SheetJS `DefinedName[]` (`Name`, `Ref`, `Sheet` index for a sheet's
  own name, `Comment`) and the set of spellings written, per scope.
- `excelFormulaAllowlist.ts`: a `name` node is safe only when the export writes that name in the scope the cell sees
  (an allowlist option carrying the written spellings); every other name stays refused, as now.
- `workbookForExcel`: sets `workbook.Workbook = { Names }` and passes the written spellings to the cells' export.
- A definition's references are written absolute (`withReferencesAbsolute`, excelAbsoluteReferences.ts): the engine writes a
  name's text into a formula as it is, so a relative reference in a name reads fixed cells, while Excel reads it from the cell
  using the name.
- Row/column edits and sheet renames/deletes already rewrite name definitions (part 1, `withFormulasRewritten`); tests here
  download after an insert and a rename and check the written definitions.
- Named LAMBDAs are not written (Excel stores their parameters under `_xlpm.`, which the export does not write for LAMBDA in cells
  either); a cell calling one keeps being written as its answer.

## Verification

- Unit tests for `xlsxNames.ts`: written / refused / circular / LAMBDA / constant / sheet scope, both directions.
- `xlsxBytes` read back by SheetJS: `Workbook.Names` present with the right scope; a cell using a written name keeps its formula and
  its cached value; a cell using an unwritten name is a value.
- The full chain (`yarn format && yarn lint && yarn build && yarn typecheck && yarn test && yarn test:engine`, `yarn quality`).
