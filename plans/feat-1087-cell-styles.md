# Cell styles (#1087)

A cell gains an optional `s` (style) beside `v` and `f`: `{bold, italic, color, fill, align, valign, wrap, border}`.
The tool writes it, the saved workbook keeps it (it is part of the cell object), the View draws it, and
Download to Excel writes it as an Excel cell style. The colour of a number format's active section
(`#,##0;[Red]-#,##0`) is drawn too.

## Vocabulary

- `bold`, `italic`, `wrap`: booleans.
- `color` (text), `fill` (background): `#RGB`, `#RRGGBB`, or one of Excel's eight format-code colour names
  (black, white, red, green, blue, yellow, cyan, magenta), any case.
- `align`: left / center / right. `valign`: top / middle / bottom.
- `border`: one line style for all four sides (`thin`, `medium`, `thick`, `double`), or an object giving it per
  side (`top`, `right`, `bottom`, `left`).

## Pieces

- `src/core/cellStyle.ts` (pure): `readCellStyle(raw)` keeps the valid parts and lists what it dropped
  (an invalid colour, an unknown key, a wrong type). A bad style never rejects a workbook: a style only
  decorates, and refusing a workbook over a typo would hide the data.
- `src/engine/formatSectionColour.ts` (pure): the colour of the section a value is shown with, by the
  same section choice the display uses (`chooseSection`, the text section for text).
- `src/vue/cellStyleCss.ts` (pure): a style and a format colour as inline CSS. Named colours go through
  theme variables so they stay readable in dark mode; a fill without a text colour gets black or white
  text by the fill's luminance. A format colour wins over the style's colour, as in Excel.
- `src/vue/styledCells.ts` (pure): the inline styles injected into the rendered table by cell id, before
  sorting and filtering move rows.
- `src/vue/xlsxStyles.ts` (pure, on XML text) and a zip wrapper in `excelDownload.ts`: SheetJS's community
  build writes no fonts, fills, borders or alignment, so the written package is patched: new fonts,
  fills, borders and cell formats appended to `styles.xml`, each styled cell's `s` pointed at its own,
  number format kept. A styled blank is written as a placeholder and emptied in the patch.
- The mini editor keeps a cell's style when it saves a new value, as Excel keeps formatting.
- The tool reply notes styles it could not read, so the agent can fix them.

## Tests

- `tests/core/test_cellStyle.ts`: valid and invalid styles both ways, generated styles round trip.
- `tests/engine/test_formatSectionColour.ts`: sections, conditions, text section, palette entries,
  and a generated check against the section the display itself picks.
- `tests/vue/test_cellStyleCss.ts`, `tests/vue/test_styledCells.ts`, `tests/vue/test_xlsxStyles.ts`:
  the CSS, the injection, and the written package read back (styles.xml and sheet XML).
- Browser check of the demo in light and dark; the exported file rendered by LibreOffice.
