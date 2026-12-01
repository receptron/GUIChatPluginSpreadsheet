# Fix: a bare undefined name is #NAME? (#355)

## Problem

A name with no bracket that nothing resolves (`=foo`, `=foo+1`, `="a"=x`) fell through `evaluateFormula` to its final `return expr` and came back as the formula's own text. As an argument it gave `#VALUE!` or the text joined in.

## Change

`evaluator.ts`: before the final fallthrough returns, a name left in the expression outside string literals throws `undefinedNameError` (`#NAME?`, type `syntax`). By then:
- functions, references and LET/LAMBDA names have been substituted;
- logical values have been read;
- every safe arithmetic and comparison form has returned.

## Out of scope

- Lowercase cell references (`=a1`) are not read as references in this engine (Excel reads them as A1). They now answer `#NAME?` instead of their text. Reading them as references is a separate issue.
- Malformed literals (`="abc`) still come back as text.

## Verification

- **Differential, main vs branch,** over every registered function's examples plus generated formulas (undefined names, bound LET/LAMBDA names, logical values, exponent numbers, ranges, arrays, sheet references in each operand position). Each changed answer has an unresolved name and became `#NAME?`. The examples answer the same, apart from clock functions.
- **`tests/engine/test_undefinedNames.ts`:** fixed cases, plus a generated check that an undefined name in any operand position makes the formula `#NAME?` and a value in its place does not.
