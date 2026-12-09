# feat: text and logical input values for sensitivity; goal seek stays numeric (#1361)

Part of #1114. Follows #1160 (sensitivity) and #1358 (`valuesAfter` writes any stored value).

## Sensitivity

- An input's `values` may hold numbers, text and `true`/`false`, mixed. A text starting with `=` is refused in the
  request: written into a cell it would be a formula, and a data table tries values.
- An input cell may hold any value but a formula: a number, text, a logical, or nothing. A formula is still refused,
  as writing a value over it would replace the model rather than vary an input.
- The reply shows each input value as the reply shows any value (`"East"`, `TRUE`, `0.05`).

## Goal seek: numeric by nature

Goal seek searches a number line for the value that makes a formula reach a target, so its changing cell must hold
a number or be blank, and its target is a number. A changing cell holding text or a logical is refused, as before;
the tool's description of `goalSeek` points to `sensitivity` for trying listed text or logical values. Goal seek's
own copy of the check is replaced by the shared one (`changingCellProblem`), which gives the same sentences and which
the solver also uses.

## Verification

- The sensitivity property over generated models: each reported value equals the output after writing that input
  value (number, text or logical) into the workbook and recalculating, with models that read text and logicals.
- The request reader over generated `values` lists: kept exactly when every entry is a finite number, a text not
  starting with `=`, or a logical.
