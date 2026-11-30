# feat: ADDRESS (#316)

`src/engine/functions/address-math.ts` (pure): `addressText` (A1 or R1C1, abs_num 1 to 4, a sheet
written before `!`, #VALUE! off the sheet or for an abs_num outside 1 to 4) and `quotedSheetName`.
`functions/address.ts` reads the arguments through the shared readers and registers ADDRESS.

Tests: `tests/engine/test_addressFunction.ts`, Microsoft's examples and a generated read-back.
