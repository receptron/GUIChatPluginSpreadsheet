# fix: General numbers show in General's display form (#600)

## Problem

A number cell with no format, or with the code `General`, can show JavaScript's digits on the card.

- With **no format**, the engine keeps the number, and SheetJS draws it with its own General. That General cuts an 11-digit number's fraction off (`17269802093.5` → `17269802093`), where Excel rounds it (`17269802094`).
- With **`General`**, `formatCellForDisplay` turned the number into `value.toString()`. The card then showed text such as `0.3333333333333333`, left-aligned.

## Change

- **Engine** (`cellFormatting.ts`): a cell whose code is `General` (any case) keeps its number at the stored boundary, as a cell with no format does. The stored value and the agent-facing reply keep every digit; only the type changes, from text of the number to the number.
- **View** (`src/vue/shownSheet.ts`): `shownWorksheet` builds the worksheet the card draws. Each finite number cell gets `generalDisplayText` as its shown text, the form `TEXT(x,"General")` writes, checked against Excel's recorded answers (#580).
- The table, copy and find read this one worksheet: `displayTexts` uses it too, so copy carries what the card shows, as Excel's copy does. The selection totals keep reading the calculated values.

## Left out

- **Narrower columns**: there Excel rounds further, to `1E-08` or `#` fill. That depends on the rendered width in characters, which is a later step.
- **The reply**: it is unchanged and keeps full precision. Whether it should also give a display form is left open.
- **A conditional code with no section for the number** still shows `value.toString()`; it is rare.
- **`TO_TEXT` of a General cell** keeps its current text.

## Verification

- `tests/vue/test_shownSheet.ts`: the issue's cases, the 11-digit rounding SheetJS gets wrong, the scientific switch, -0, NaN and Infinity, and generated numbers against `generalDisplayText`.
- `tests/vue/test_copyRange.ts`: the copied text equals the rendered text over generated sheets.
- `tests/engine/test_cellFormatting.ts`: General keeps the number, in any case.
- Headless Chromium, light and dark: the demo with General cells and unformatted cells.
