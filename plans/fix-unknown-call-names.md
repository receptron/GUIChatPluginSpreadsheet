# Fix: an unknown function name with digits is #NAME? (#343)

## Problem

`isCallableName` accepted a name with digits before `(` only when it was registered, so `SHA256(A1)` or `FOO1(2)` was read as a cell reference followed by a bracket. The formula answered `#ERROR!` or its own text (`0(1,2)`). Excel resolves a name before `(` as a function first, and an unknown one is `#NAME?`.

## Change

- `registry.ts`: `isCallableName` accepts any name shaped as a function name. An unregistered one reaches the existing `nameError` path, as letters-only names already did.
- `cellBuilder.ts`: guessing whether TYPED text (no `=`) is a formula keeps the old, narrower rule (letters-only or registered), so text like `B12(x)` stays text.

## Out of scope

- A bare unknown name (`=FOO`) is a different path and gets its own issue.
- LET and LAMBDA names shaped like cells (`x1`, `f1`) are unchanged: they were `#NAME?` before and still are (Excel refuses them).

## Verification

- Differential over generated formulas mixing registered and unknown digit names, LET/LAMBDA and string literals, main vs branch: every changed answer has an unknown digit name before `(` outside a literal. Apart from a few formulas that also give a function too many arguments (only which error shows first changed), each change is `#NAME?`.
- `tests/engine/test_unknownCallNames.ts`: fixed cases, plus a generated check that an unknown call anywhere makes the formula `#NAME?` and a known one in its place does not.
