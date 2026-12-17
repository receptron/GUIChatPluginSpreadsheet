# A bracket between a range's ends keeps a sheet prefix off the far end (#1807)

`=('My Sheet'!D1):$B2` is written to an .xlsx or .ods file as `'My Sheet'!D1:$B2`. Written bare, a sheet prefix covers
both ends of a range (Excel reads `Data!A1:B2` as one reference), so the file's formula reads `B2` on `My Sheet`; in
brackets it does not, and `B2` is on the formula's own sheet. The engine answers `#VALUE!` for the first and a value for
the second. The same happens with the bracket on the right (`Data!A1:(B2)`, `Data!A1:(B2:C3)`), with a 3-D left end,
and with a bracketed range on the left (`(Data!A1:B2):C3`).

## Cause

The Excel-grammar parser (`excelFormulaParser.ts`) keeps no node for brackets. It builds the same tree for
`(Data!A1):B2` and `Data!A1:B2`: a range whose right end names no sheet, which the printer, the .ods writer and the
Excel allowlist all read as on the left end's sheet.

## Fix

- `src/vue/rangeSheets.ts` (new, pure): the rule. `sheetOf` (moved from the allowlist); `isSetApart(left, right,
  bracketed)`: a bracket between the ends, a left end naming a sheet, and a right end that is a reference naming none
  (a cell, a column, a row, or a range starting with one); `isOneSheetRange(node)`: the allowlist's same-sheet test,
  false for a range set apart.
- `excelFormulaAst.ts`: a range node may carry `apart: true`, its right end then on the formula's own sheet.
- The parser sets it where `isSetApart` holds for a `:` with either operand in brackets.
- The printer keeps the bracket for such a node (around the right end, or around the left when the right is a whole
  column or row, which a bracket would turn into a name) and does not let a dialect write it as one reference, so the
  .ods writer writes `[$Data.A1]:([.B2])` as LibreOffice does. `odsNameDefinition` does not take it as a range.
- The allowlist reads it through `isOneSheetRange`, so the Excel download, and the .ods download built from it,
  keep such a formula as its value: the existing rule for a range whose ends are on two sheets (`B2:Data!A1` is
  already refused). `=Data!A1:B2`, `=(Data!A1):Data!B2` and `=(A1):B2` stay formulas.

Left out: a bare chain (`Data!A1:B2:C3`), which prints back as written; a bracketed operand of the intersection
operator, where the engine itself answers otherwise than Excel (agentcalc).

## Tests

- `tests/vue/test_rangeSheets.ts`: the rule both ways: each end shape, sheet or none, bracketed or not, 3-D, chains,
  names and calls (never set apart), and malformed trees.
- Parser, printer, allowlist and .ods writer cases for the shapes above; the generated print-then-parse property
  (`formulaAstGenerator.ts`) builds set-apart ranges too.
- Mutation check: invert each decision of the rule and of its callers, and see a test fail.
- The .ods round-trip property over seeds 0–2999, before and after.
