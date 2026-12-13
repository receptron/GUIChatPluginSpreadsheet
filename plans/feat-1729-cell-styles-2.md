# Cell styles, round 2: font face and size, underline, strike-through, indent and rotation (#1729)

Part of #1724.

## Problem

A cell's `s` holds bold, italic, colours, fill, borders, alignment and wrap. An opened .xlsx drops a
font's face and size, underline and strike-through, and an alignment's indent, rotation and
`justify`, and the reply names each as not kept. Headers in a larger font and indented account trees
are common in financial models, so a round trip through the card loses them.

## Ground truth

- ECMA-376 Part 1 §18.8.22 (`font`: `name`, `sz`, `u`, `strike`) and §18.8.1 (`alignment`:
  `indent`, `textRotation`, `horizontal="justify"`).
- openpyxl 3.1.5 (`uv run`), reading the Download back: a committed download of a workbook using
  every new part, and what openpyxl reads of it (`cell.font`, `cell.alignment`). The test checks the
  committed file still matches what the Download writes now, so the openpyxl reading stays current.
- The openpyxl-written styles fixture (`fixtures/xlsx-styles`), whose face, size, indent, rotation
  and justify cells are now kept, compared against openpyxl's own reading.
- Excel-saved files already vendored from IronCalc (`fixtures/xlsx`): their cells in a size other
  than the workbook default read with that size. No Excel 365 is available on this machine to save
  a new file, so underline, strike-through, indent and rotation rest on openpyxl's files.

## Design

- `cellStyle.ts`: new parts `font` (a face name), `size` (points, Excel's range), `underline`
  (`single` / `double`), `strike`, `indent` (levels, Excel's range) and `rotate` (ECMA-376's
  `textRotation`: degrees counter-clockwise, past a quarter turn clockwise, or the vertical stack
  value); `align` also takes `justify`. The readers for the new parts live in their own pure file
  (`styleTextParts.ts`). A face name is read only in a plain set of characters (letters, digits,
  spaces, `-`, `_`, `.`) and Excel's length limit, so it can be written into CSS and XML as is.
- Import (`xlsxStyleImport.ts`, the font reading moved to `xlsxFontImport.ts`): a font's face and
  size are kept where they differ from the workbook's default font, which every cell takes; its
  underline (single or double) and strike-through are kept. Accounting underlines, superscript and
  subscript, outline and shadow, a heading (theme) font and a face whose name cannot be read stay
  named as not kept. An alignment's indent, rotation and `justify` are kept; shrink to fit, reading
  order, `fill`, `distributed` and `centerContinuous` stay named.
- Download (`xlsxStyles.ts`): the font writes `strike`, `u`, `sz` and `name` in CT_Font's order; a
  font with its own face drops `scheme`, so Excel draws the named face rather than the theme's. The
  alignment writes `justify`, `indent` and `textRotation`.
- Card (`cellStyleCss.ts`): the face, falling back to the card's sans-serif faces when the browser
  lacks it; the size in points; underline (double drawn double) and strike-through; indent as
  padding on the side the text starts from. Rotation: the vertical stack and the two quarter turns
  through `writing-mode`, so the row grows to fit; another angle turns the cell's text inside an
  inline block (`turnedCells.ts`, pure, wired in `useStyledTable.ts`), which does not grow the row.
- Tool schema (`definition.ts`, not SYSTEM_PROMPT): the new parts in `CELL_STYLE_SCHEMA`.
- The reply's note on what was not kept (`xlsxStyleNote.ts`) names only what is still dropped.
- Docs: `docs/workbook-features.md` (Cell styles) and `docs/import-export.md` (what an .xlsx keeps).

## Tests

- `test_cellStyle.ts`: each new part read and refused in both directions (wrong type, out of range,
  non-integer indent or rotation, empty or unreadable face, unknown underline).
- `test_xlsxStyleImport.ts`: font parts against the default font, accounting underline still named,
  alignment parts.
- `test_xlsxStylesRoundTrip.ts`: the generated styles also take the new parts; every `s` reads back
  equal (seeded, `XLSX_STYLES_SEED`).
- The openpyxl reading of the Download, and the openpyxl-written and Excel-saved fixtures.
- `cellStyleCss` and `turnedCells` cases; the card checked in a browser with a screenshot.

## Out of scope

- Theme fonts (`<scheme>`), superscript and subscript, accounting underlines, rich text runs (#1741).
- Conditional-format looks keep fill, colour, bold and italic only.
