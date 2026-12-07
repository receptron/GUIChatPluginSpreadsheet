# Fix: a space beside the range operator `:` (#925, part of #680)

## Problem

`=SUM(A1 :B2)`, `=SUM(A1: B2)` and `=SUM(A1 : B2)` are not ranges on main: each reference is replaced by its value and the leftover `1 :20` is read as a time. Excel reads all three as `A1:B2` and stores them without the spaces.

## Rule

A run of spaces directly before or after a `:` is layout when the nearest token on each side of that `:` can end a reference:
- left: a word (cell, column, name, `$` forms), a whole number (row), a quoted sheet name, or `)`;
- right: a word, a whole number, a quoted sheet name, or `(`.

Everything else is left as written: the intersection operator (a space with no `:` beside it), text literals (`"1 :4"`), a decimal or other literal beside `:`, tabs and line breaks (refused by the engine everywhere today, as Excel refuses tabs on entry).

The rule lives in `src/engine/rangeColonSpaces.ts` (pure, token based, on `formulaTokens`).

## Call sites

- `readAsExcel` (calculator.ts): the body is closed first, so every later pass (range chains, trim ranges, off-grid names, intersections) sees `A1:B2`.
- The spill-candidate scan in calculator.ts, which reads the raw text.
- `storedFormula` (FORMULATEXT): Excel's stored form has no spaces beside `:`.
- `extractCellReferences` (editor highlight of referenced cells).

Left out: criteria formulas evaluated by the database functions and INDIRECT text, which do not go through `readAsExcel` today for any of its passes.

## Verification

- Unit tests for the rule both ways (closed and kept cases, empty and malformed input).
- Old/new differential over generated formulas with and without spaces around `:`, intersections and text literals: every changed answer must be a formula with a space next to `:` between two reference operands, and must equal the answer of the same formula without those spaces. The generator and property become a permanent test.
- Census old vs new over the goldens: nothing that matched before fails (no recorded case has a space next to `:`).
