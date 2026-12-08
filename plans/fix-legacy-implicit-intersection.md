# Legacy formulas from an .xlsx keep Excel's implicit intersection (#1133)

## Problem

The .xlsx import keeps every formula as written. A formula saved without the dynamic-array flag (no `cm`,
SheetJS `D`) is a legacy formula: Excel evaluates it with implicit intersection, and Excel 365 shows an `@`
wherever one applies. Here it is evaluated as a dynamic-array formula, so `=L:L`, `=ROW(L3:Q8)` or
`=FLOOR($A3,$AD$47:$AH$47)` spill or answer `#SPILL!` where Excel shows one value.

## Rule (Excel's, as formulon models it)

Excel 365 shows a legacy formula with an `@` before each node that is multi-valued where one value is
taken. Formulon (`io::xlsb::legacy_intersections`, `src/io/xlsb/ptg_formula_flags.cpp`, Apache-2.0, the
commit THIRD_PARTY_NOTICES already names) models it and pins it with cases checked against Excel's
`Formula2`. This port follows it:

- A node's shape without lifting: a multi-cell reference, an array, or one value. Ranges, whole columns
  and rows, spills and 3-D spans are references; array constants are arrays; a call is what it returns
  (INDEX, OFFSET, INDIRECT, ROW/COLUMN, XLOOKUP, IF/CHOOSE/IFERROR/IFNA passing an argument through, and
  the built-ins that return arrays).
- Where one value is taken: the formula itself, an operator's operand (unless its parameter takes arrays),
  and an argument whose class (`src/engine/parameterClasses.ts`, with IFERROR and TRANSPOSE value class in
  a legacy formula) reads a value. Everything under an array-class argument is evaluated as an array.
- The `@` goes before the node, inside brackets that wrap it (`(@A1:A3)`).

Out of scope, left as written (the formula is unchanged): defined names, LET, LAMBDA and the calls that
take one, OFFSET or INDIRECT given a multi-valued offset or text, INDEX or XLOOKUP given an array constant
where one value is taken, and an `@` that would stand before a range or intersection this engine's `@`
does not read whole. Each is rare in a legacy file and needs more of formulon's model than it buys.

Legacy array formulas (Ctrl+Shift+Enter) evaluate as arrays and take no `@`. Spreading one answer over a
multi-cell CSE range is a separate engine feature and stays with #1133.

## Changes

- `src/vue/excelFormulaParser.ts`: optionally records where each node's text starts, so an `@` can be
  inserted into the formula as written instead of reprinting it.
- `src/engine/parameterClasses.ts`: exposes the class letter of an argument.
- `src/core/legacyShapes.ts`, `src/core/legacyIntersections.ts`: the pure rule: where a legacy formula takes
  an `@`, and the formula with them inserted (or as it is when out of scope).
- `src/core/xlsxCellImport.ts`: a formula cell without an array formula applies it.
- Excel download: `@` is written as `_xlfn.SINGLE(…)` in the dynamic-array formula, as Excel stores it,
  instead of dropping the formula.

## Verification

- Formulon's cases for `legacy_intersections`, both directions, plus generated formulas for properties.
- Old vs new parser over generated formulas: identical trees.
- `XLSX_GROUND_TRUTH_DIR=… node --import tsx --test tests/core/test_xlsxExcelSaved.ts` before and after,
  cell by cell: newly agreeing cells, none newly disagreeing.
- Round trip: an imported legacy formula downloads with `_xlfn.SINGLE` and reopens as the same formula.
