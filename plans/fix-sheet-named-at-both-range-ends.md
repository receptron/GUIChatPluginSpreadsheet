# fix: a range whose two ends both name the sheet (#503)

## Problem

`Data!A1:Data!A2`, the sheet named again at the second end, is not read as a range: `=SUM(Data!A1:Data!A2)` is 0,
`=ROWS(Data!A1:Data!A3)` is `#VALUE!`, and `=Data!A1:Data!A2` shows `1:2`. Quoted names (`'My Sheet'!A1:'My Sheet'!A2`)
and names in another case (`Data!A1:data!A2`) fail the same way. Two ends on different sheets (`Data!A1:Other!A2`)
answer 0 silently.

## Approach

- A pure function in its own file, `sheetRangeEnds.ts`: `withSheetNamedOnceAtEnds(formula)` rewrites each range whose
  two ends name a sheet, outside string literals.
  - Both ends name the same sheet, compared as `sameSheetName` compares them (without case): written with the sheet
    once, `Data!A1:A2`, the form every reader already understands.
  - The ends name different sheets: `#REF!` in its place. Excel gives no meaning to a range spanning two sheets this
    way (its 3-D form is `Sheet1:Sheet2!A1`); the error code is inferred, not checked in real Excel.
  - Ends of different kinds (a cell and a column) are left as written.
- `evaluateFormula` applies it before anything reads the formula, so every path that evaluates text (a cell, a part
  explained to an agent, a custom function's call) reads the range. It replaces the narrower `withSheetNamedOnce`,
  which only ran after an INDEX call was resolved and compared names with case.
- `referencedAreas` (the cells an agent is told a formula reads) applies it too, so the range is one area.

## Left out

- References across several sheets (`Sheet1:Sheet2!A1`) stay unsupported; how they answer is unchanged.
- A sheet name at only the second end (`A1:Data!A2`).
- A name no sheet has, at both ends: rewritten like any other, then read as a missing sheet is read today.

## Tests

- `tests/engine/test_sheetRangeEnds.ts`: the rewrite for bare, quoted, case-differing, `$`-anchored, column and row
  ends, literals left alone, mismatched sheets, mismatched kinds; through the engine SUM, ROWS, a spilled range,
  INDEX and the reply's referenced areas; a generated check that `S!X:S!Y` answers as `S!X:Y` for any case of S.
