# feat #1309: named LAMBDAs in the .xlsx download

Excel stores a named LAMBDA as `_xlfn.LAMBDA(_xlpm.x,_xlpm.x*2)`: each parameter, declared and read, under `_xlpm.`;
a formula calling it is stored as `Double(A1)`.

- excelLambda.ts (pure): a definition whose root is LAMBDA, with plain, distinct parameters (not `R`/`C`), and a body
  the allowlist passes, with the parameters seen as names over any name of the same spelling. Parameters are renamed
  through `withLeavesMapped` (excelFormulaAst.ts), which `withReferencesAbsolute` now uses too (differential-checked).
- Allowlist: a call of a written LAMBDA name is safe; the same name read as a value is not.
- xlsxNames: LAMBDA names are candidates; per sheet, `lambdas` lists the written LAMBDA spellings the sheet sees, and
  the download passes them to the cell export.
- Left out, callers written as answers: optional `[y]` parameters (do not parse), LET/LAMBDA inside the body,
  a parameter called as a function, a name aliasing a LAMBDA.
- Proof: round trip through SheetJS and `importedFormula` (the import's reading), answers equal; row insert/delete
  moves a LAMBDA's references.
