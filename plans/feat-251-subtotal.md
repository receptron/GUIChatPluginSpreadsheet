# feat: SUBTOTAL (#251)

SUBTOTAL was #NAME?. A table with subtotals per group and a grand total is the usual place for it,
in sheets people write and sheets a model writes.

- `subtotalRanges.ts` (pure): the function a number names (1–11; 101–111 the same, since no row is
  hidden here; any other is #VALUE!), whether a formula is a SUBTOTAL, what each function answers
  over no values, and `rangesWithout`, which cuts a reference into row runs around skipped cells.
- `functions/subtotal.ts`: reads the function number, cuts each reference around the cells that
  hold another SUBTOTAL, and hands what is left to the registered function (SUM, AVERAGE, …), so
  each function keeps its own rules. A reference with nothing skipped is passed as written.
- `cellFormula` on the evaluator and function contexts (calculator.ts): the formula a referenced
  cell holds as written, which SUBTOTAL needs to tell a nested SUBTOTAL.

Verification: `tests/engine/test_subtotal.ts`, including a SUBTOTAL on another sheet.
