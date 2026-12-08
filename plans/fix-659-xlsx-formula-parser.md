# Download to Excel: decide which formulas to keep with an Excel-grammar parser (#659)

## Problem

The Excel download keeps a formula only when a token scanner (`src/vue/xlsxFormula.ts`) finds nothing Excel would read otherwise. The scanner refuses valid formulas, such as an unquoted non-ASCII sheet name (`=SUM(基準!B:C)`) and a sheet-qualified range end (`=SUM(Data!B:Data!B)`), and copies the source text through, so the file holds the user's spelling rather than Excel's.

## Approach

Three pure modules in `src/vue/`, wired together by `excelStoredFormula`:

- `excelFormulaParser.ts`: a recursive-descent parser over `formulaTokens`, producing an AST (`excelFormulaAst.ts`). It reads Excel's grammar: cells, columns and rows as range ends, sheet prefixes (plain, quoted, non-ASCII, 3-D spans `Jan:Mar!` and `'Q1:Q2'!`), calls, operators by Excel's precedence (`:`, intersection, prefix signs and `@`, `%`, `^`, `* /`, `+ -`, `&`, comparisons), the spill `#`, unions in brackets, array constants, strings, errors and booleans. Brackets are not kept as nodes; the printer adds them where precedence needs them. It reads two spellings: what a user types (a `_xlfn.` name is then a name the engine does not know) and what a file stores (`_xlfn.` and `_xlws.` dropped, `_xlfn.ANCHORARRAY(A1)` read as `A1#`, `_xlfn.SINGLE(x)` as `@x`), so an import can use it later.
- `excelFormulaAllowlist.ts`: whether every node is one Excel reads as this engine does. Refused: names (a LET name, a defined name, an off-grid reference), functions Excel lacks or stores under prefixes this does not write (LET, LAMBDA and their kin), `@`, a spill after anything but a cell, range ends of different kinds or on different sheets, unions or intersections of values, and what Excel's limits forbid (formula length, function nesting and text-constant length past Excel's specification limits).
- `excelFormulaPrinter.ts`: the AST in a file's spelling: `_xlfn.` and `_xlfn._xlws.` prefixes from `excelFunctionNames.ts`, `_xlfn.ANCHORARRAY` for a spill, sheet names quoted where Excel needs quotes, references in capitals.

A space between a function's name and its bracket (`= subtotal (9,A1)`) stays refused: the engine answers `#NAME?` for it, so writing it as a call would change the cell's answer in Excel. Formulon's parser, built against Excel, also reads it as a name meeting a bracket, not a call.

## Verification

- Round trip over every formula in the formulon goldens (all targets) and the IronCalc goldens: parse, print, parse again, and the AST must be equal.
- Every `_xlfn.` / `_xlfn._xlws.` spelling compared with formulon's `io/future_functions.cpp` table.
- Old against new over the goldens' formulas: every formula whose keep-or-write-as-answer decision changed, listed with its reason in the PR.
- Tests in both directions (`tests/vue/test_xlsxFormula.ts`, `tests/vue/test_excelFormulaParser.ts`): the issue's cases, everything the old tests refuse, malformed text, unbalanced brackets, unknown functions, very long formulas; a property test that generated ASTs print and parse back to themselves, its seed printed.
- Mutation check of the allowlist and printer rules.
