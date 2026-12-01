# Fix: lowercase cell references are read as references (#357)

## Problem

Every reader of references in the engine matches upper case only, so `=a1` was read as an unknown name (`#NAME?` since #355). Excel reads `a1` as A1.

## Change

- `referenceCase.ts` (new, pure): `withUppercaseReferences(formula)` upper-cases every cell reference (`a1`, `$c$3`, `a1:b2`) and every column range (`a:a`). It leaves alone:
  - string literals and quoted sheet names;
  - a word before `(` (a function, such as `log10` or `atan2`);
  - a word before `!` (a sheet name);
  - any other word or number (`1e3`, `abcd1`, `foo`, a LET name).
- `calculator.ts`: a formula is read through it once, where it is evaluated and where spill candidates are found.
- `dateDisplay.ts`: the date-display decision reads the formula through it too, so `=a1` on a date cell shows a date.

## Out of scope

- Stored formula text is unchanged (Excel shows it upper-cased; that is a display question).
- Highlighting of a lowercase reference in the editor is unchanged.

## Verification

- **Differential over generated formulas, main vs branch:**
  - with upper-case references, the branch answers as main;
  - with lowercase references, the branch answers as main does for the upper-case form.
- **Registry examples differential:** each change involves a lowercase reference and equals main's answer for the upper-cased formula.
- **The real app:** with a lowercase sample, the cells answer as with upper case and the other samples are unchanged.
- **`tests/engine/test_lowercaseReferences.ts`:** the rule both ways, formula cases, and a generated check that either case answers the same.
