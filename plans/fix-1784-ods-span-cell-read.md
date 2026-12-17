# Read a 3-D reference to one cell back as that cell (#1784)

`test_odsWrite` "generated formulas" fails for `ODS_WRITE_SEED=78961`: the stored formula
`'FALSE:My Sheet'!C2:C2:D3` reads back from the .ods as `'FALSE:My Sheet'!C2:C2:C2:D3`.

## Cause

The writer spells Excel's 3-D cell `Data:Other!C2` as `[$Data.C2:$Other.C2]`, as LibreOffice does. The import
(`excelReference` in `odsFormula.ts`) reads that bracket as the range `Data:Other!C2:C2`, not as the cell. Alone the
two mean the same. In a chain, `Data:Other!C2:C2:D3` is written `[$Data.C2:$Other.C2]:[.C2]:[.D3]` and reads back
with one more corner. The sheet name `FALSE` plays no part.

Ground truth, LibreOffice (`soffice --convert-to`), both ways:

- xlsx `SUM(Data:Other!C2)` → ods `[$Data.C2:$Other.C2]` → xlsx `SUM(Data:Other!C2)`.
- xlsx `SUM(Data:Other!C2:C2:D3)` → ods `[$Data.C2:$Other.C2]:[.C2:.D3]` → xlsx `SUM(Data:Other!C2:C2:D3)`.
- LibreOffice reads the plugin's current output and a fully joined one as the same range, so the written file is
  right. Only the import's reading is off.

## Fix

The rule goes in a pure function in its own file: a range whose ends name the same cell, on two different sheets, is
that cell on the span of sheets. `excelReference` uses it. A whole column or row keeps both ends, because Excel cannot
write `Data:Other!A` alone. Ends whose `$` marks differ (`$C$2` and `C2`) stay a range, as LibreOffice keeps them.

## Tests

- The rule, both ways: a span cell; the same sheet twice; no sheet; different cells; `$` differences; columns; rows;
  sheet names that differ only in case.
- `excelFormulaOfOds` on LibreOffice's own spellings above, and the seed's formula as a regression.
- Mutation check: invert each condition, and the tests must fail.
- A seed sweep of the generated property, before and after.
