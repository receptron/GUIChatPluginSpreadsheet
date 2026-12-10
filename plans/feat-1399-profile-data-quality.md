# feat: data-quality problems in the data profile (#1399)

Part of #1397.

## Goal

The data profile (`profile: true`) lists problems for header names and duplicate rows. Add the dirt that
breaks a GROUPBY or a lookup, per column, at its cells:

1. **Stray spaces** in typed text: leading, trailing, two or more in a row, or a non-breaking space
   (U+00A0, which TRIM and Sheets' Trim whitespace leave in place).
2. **One value written several ways**: texts equal once surrounding spaces are stripped and case is folded,
   as pandas' `df[c].str.strip().str.casefold()`. Worded as a question, since case can matter in codes.
3. **Outliers** among a column's numbers by the IQR rule, through the same `outlierFlags` OUTLIERS uses.
4. **Numbers or dates written as text** (typed text the cell entry would read as a number or date, kept as
   text by a Text format) in a column that also holds numbers or dates.

## Design

- Each rule is a pure function in its own file under `src/core/` (`textSpaces.ts`, `spellingVariants.ts`,
  `columnOutliers.ts`, `columnDirt.ts` composing them into problem lines with cell names).
- `dataProfile.ts` adds the lines after the header and duplicate-row problems; `dataProfileNote.ts` keeps
  its existing caps (a few problems per sheet, the rest counted; a few cells per line, the rest counted).
- A clean column adds nothing, so a clean workbook's profile is unchanged: measured old vs new.

## Verification

- Ground truth: pandas (strip/casefold nunique, quantile IQR fences) through a committed fixture
  generator under `tests/tools/`, run with `uv run`.
- Unit tests both directions, a generated property test (clean columns report nothing; each injected
  defect is reported once at its cell) with a printed seed.
- The real app: demo dev server, profile reply checked in a browser.
