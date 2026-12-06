# feat: ARRAYFORMULA (#662)

Google Sheets' ARRAYFORMULA(array_formula) spills an array formula and lifts non-array functions over ranges. This engine already evaluates every formula as a dynamic array, so the function answers its argument unchanged.

## Change

- `src/engine/functions/arrayformula.ts`: the handler evaluates its one argument as a value and answers it; registered with `spills: true` so a table answer spills.
- README: listed with the Sheets functions, and among the functions the xlsx download writes as their answers (Excel has no ARRAYFORMULA; `excelStoredFormula` already refuses names outside `EXCEL_FUNCTION_NAMES`).

## Tests

- `tests/engine/test_arrayFormula.ts`: Google's sample usages, the property that wrapping a formula changes nothing over a set of inner formulas, use inside another function, errors and wrong argument counts.
- `tests/vue/test_xlsxFormula.ts`: an ARRAYFORMULA formula is written as its answer.
