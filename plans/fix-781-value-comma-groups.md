# VALUE: comma groups as a formula reads them

Part of #680 (row 1 of the census refresh). Part of #685. Issue #781.

## Rule (from Excel's recorded answers, en-US and ja-JP agreeing)

- In a formula's reading of number text (VALUE, arithmetic, criteria, NUMBERVALUE's rest), a group after a comma has at least three digits (`1,2345` is 12345).
- The first group is not all zeros (`0,123` and `00,123` are no number; `043,472` is 43472).
- A typed cell's reading is not touched.

## Design

- `src/engine/numericCoercion.ts`: `parseNumericString`'s forms take the whole-number reader as an argument (`numericStringValue`). A cell's typing keeps the three-digit groups; `formulaNumberText` passes the formula's groups to it, to the currency forms and to the sign-then-spaces form.

## Verification

Census old against new; a generated old-against-new differential over comma-grouped text in VALUE, `"…"+0`, COUNTIF criteria, NUMBERVALUE and typed cells; tests in both directions.
