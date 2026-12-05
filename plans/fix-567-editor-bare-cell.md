# The mini editor opens a bare cell as its `{ v }` form (#567)

## Problem

A stored cell may be a bare value (`"=A1+1"`, `5`). The calculation reads it as `{ v }` (#545), but `openMiniEditor` sent anything that was not an object with `v` to the text branch: a bare formula opened as the text `=A1+1` with no references highlighted, and a bare number as the text `5`, which saving unchanged wrote back as text.

## Change

- `src/vue/editorFields.ts`: `editorFieldsFor(cell)` is the rule, pure. A bare value is read as the `{ v }` it stands for; a formula or number opens in the object form with its format, anything else as text.
- `src/vue/useMiniEditor.ts`: `openMiniEditor` sets its fields from `editorFieldsFor`.

## Verified

- An old-vs-new differential over generated cells (the old branches copied verbatim): equal for every `{ v }` cell holding a value; different for bare formulas and numbers (the fix) and for `{ v: null }`.
- The real View (headless Chromium): a bare `"=A1+1"` and a bare `5` open in the object form, as `{ v: "=A1*3" }` does; no console errors.

## Decided

- `{ v: null }` opened as the text `null` (and saved back as that text). It now opens empty, as the calculation reads it.

## Left alone

- `{ v: true }` opens as the text `true` and saves back as text, for both forms.
