# fix: a formula typed with a leading `=` in the cell editor (#722)

Part of #680.

## Problem

In the demo's cell editor, typing `=A2+0` into the formula field stores `==A2+0`, which calculates to `#ERROR!`.
`parseNonStringInput` adds `=` to any text that looks like a formula, even when the text already starts with one.

## Change

- `parseNonStringInput`: trimmed input that starts with `=` is returned unchanged, before the date and formula guesses.
- Inputs without a leading `=` are classified exactly as before.

## Verification

- Unit tests in `tests/engine/test_cellBuilder.ts`: leading-`=` inputs of each shape, and a generated property: for any input
  without a leading `=`, the result is unchanged from before; for any input with one, the result is the trimmed input.
- Old-vs-new differential over generated inputs (throwaway harness).
- Browser: the demo stores `=A2+0` and shows `#VALUE!` (A2 is text), and `=B2+0` shows the number.
