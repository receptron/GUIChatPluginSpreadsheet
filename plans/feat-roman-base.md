# feat: ROMAN, ARABIC, BASE, DECIMAL (#330)

`src/engine/functions/numeral-math.ts` (pure):
- `romanText`: forms 0 to 4. Each 4 or 9 digit borrows up to `form` smaller letters before the
  larger one, the algorithm LibreOffice uses, which gives every form Microsoft's page shows for 499.
- `arabicValue`: each letter before a larger one is subtracted, so the concise forms read back.
- `baseText`, `decimalValue`.

`functions/numerals.ts` reads the arguments (TRUE and FALSE as ROMAN's forms 0 and 4) and registers
them; they join the element-by-element list in registry.ts.

Tests: `tests/engine/test_numerals.ts`, Microsoft's examples, an exhaustive ROMAN→ARABIC read-back,
and a generated BASE→DECIMAL read-back.
