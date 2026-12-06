# Refuse what Excel refuses: operators, separators, references past the grid (#660, #655)

## Problem

- #660: `=1**2` calculates (JavaScript's power), and a top-level `,` or `;` comes back as text. Excel refuses
  these formulas.
- #655: a reference past column XFD or row 1048576 is read as cells. `A1:Sheet2` reads `Sheet2` as column
  SHEET, row 2, so one workbook takes minutes. To Excel such a token is a name, so an undefined one is `#NAME?`.

## What Excel answers

- Operators: ISO 29500's formula grammar has no `**`, `&&`, `==` or `!=`. A `,` outside brackets and a `;`
  outside an array constant are not in it either. Excel refuses these formulas.
- The grid: columns A to XFD, rows 1 to 1048576. Past them a cell-like token is a name, so `=XFE1` is
  `#NAME?` and `=IFERROR(XFE1,5)` is 5. For INDIRECT's text that names no reference, Microsoft's page gives
  `#REF!`.
- A range chain naming a sheet on a later part (`A1:Sheet2!B1`): formulon, which records Excel 365, carries
  the sheet to the bare parts (`range_resolvers.h`, `merge_range_endpoint_sheets`). This is the formula #655
  started from.

## Approach

One rule decides both the engine and the xlsx export (#650):

- `src/engine/formulaTokens.ts`: the export's tokenizer, moved from `src/vue/xlsxFormula.ts` unchanged.
  The engine passes its own error literals (`#SPILL!`, `#CALC!`).
- `src/engine/formulaSyntax.ts`: the export's `inPlace` and `separatorsInPlace`, moved unchanged.
  `operatorsAndSeparatorsInPlace(body)` applies them for the engine. A character outside Excel's
  punctuation counts as part of an operand, so a name such as `売上` is not judged.
- `src/engine/excelGrid.ts`: the export's `withinSheet`, now `isOnExcelGrid`, and the grid's size.
  `cellArray`'s `MAX_TABLE_ROWS` / `MAX_TABLE_COLUMNS` and `core`'s `EXCEL_SHEET` take it from there.
- `src/engine/offGridReferences.ts`: a reference run holding a cell, column or row past the grid is
  written as `#NAME?`. A name that a LET or LAMBDA in the formula binds is left alone, and so is a
  registered function handed by name (`MAKEARRAY(2,2,SUMXMY2)`).
- `src/engine/rangeChainSheets.ts`: a chain naming a sheet after its first part is written with the sheet
  once at its front. Two sheets give `#REF!`, the convention `withSheetNamedOnceAtEnds` already uses.
  A part's error is the answer. A span of sheets (`Jan:Mar!A1`) is left alone.
- Where the engine turns a range into cells (`expandRange`, `rowsOfRange`, the element table of an
  array operand), an area past the grid is refused. A call's answer can still make such a range
  (`CHOOSE(1,A1,FALSE):OFFSET(Sheet2!A1,0,0)` reads `A1:Sheet2`). The parsers that the core's
  "not a cell" messages use are left alone.
- `calculator.ts` `resolveFormulaCell`: refused syntax throws `#ERROR!`, as other parse failures do.
  Then the chain and off-grid rewrites run before the existing ones. INDIRECT's text past the grid gives
  `#REF!`.

## Verification

- Unit tests both ways for each pure function, and calculated answers.
- Old-vs-new differential over generated workbooks (`tests/engine/formulaGenerator.ts` plus
  `tests/engine/strictSyntaxGenerator.ts`). Every changed cell is classified and explained.
- Harvested: `tests/engine/test_strictSyntaxGenerated.ts` holds the generator's properties.
- The real app, once.

## Left out

- `=A1 B1` with no intersection answers `#ERROR!`, where Excel gives `#NULL!`.
- A LET or LAMBDA name starting with `xfe` (`LET(xfe1,5,xfe1)`) is `#NAME?`. This was so before.
- `INDEX(A:A,1):Sheet2!B1`: Excel leaves a call's partner on the formula's own sheet, so this is
  `#VALUE!`. The engine reads it on Sheet2, as before.
