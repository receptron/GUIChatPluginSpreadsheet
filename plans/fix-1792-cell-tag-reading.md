# fix: one rule reads a rendered cell's tag (#1792)

## The rule

A pass over the rendered table reads a cell's opening tag whole, whatever its attribute values hold. SheetJS writes a
line break in a cell's `data-v` as a raw `<br/>`, so a tag read as `<td[^>]*>` ends inside that value.

## Reproduced (origin/main 4d6b206f, the demo in Chrome; data `[["a","one\ntwo","c"],["b","plain","d"],["merged\nbreak",null,"e"]]`)

- `sheetHeadings` `CELL_TAG`: the column letters skip every column whose first-row cell breaks lines (`A`, `C` over three
  columns; a first row of line-break cells and SPARKLINE charts showed only `B`), so the letters stand over the wrong columns.
- `markedCells` `CELL_TAG`: a note on a line-break cell is not marked (B1 has no marker, C1 has).
- `sheetLayoutView` `DATA_CELL`: hiding column B takes B2 out but leaves B1, so row 1 has a cell too many; a merged A3:B3
  that breaks lines keeps `colspan="2"` with B hidden.
- `sparklineCells` `CELL`: not reproducible. A SPARKLINE cell's value is `""`, so it never holds a `<br/>`, and a line-break
  cell before it is consumed to its own `</td>`; charts draw beside line-break cells on main. Routed through the shared
  rule all the same, so no pass reads a cell its own way.

## Fix

- `src/vue/cellTags.ts` (new, pure): `CELL` (a whole data cell: attributes and content) and `CELL_OPENING` (its opening
  tag). A tag ends at its first `>` that does not close a `<br/>`: SheetJS escapes `<`, `>` and `"` in a value but writes
  a line break as a raw `<br/>`, and a number format in `data-z` as it is, quotes included (`data-z="0 "kg""`), so a
  pattern that reads a quoted value to its closing quote would lose such a cell. `tagAttributes` reads a tag's attributes
  by name, any HTML attribute name. `CELL` and `tagAttributes` move here from `cellSpans.ts`.
- `sheetHeadings`, `markedCells`, `sheetLayoutView`, `sparklineCells`, `cellSpans`, `rowBound` read cells through it.
  `markedCells`, `sheetLayoutView` and `sparklineCells` read the id with `tagAttributes`; `sheetHeadings` keeps reading
  the id and `colspan` from the whole tag, as before, and `sheetLayoutView` its `colspan`. `sheetLayoutView` rebuilds a
  narrowed cell from its attributes and content rather than cutting the tag at its first `>`.

Left out: `th` patterns (the card writes those headings itself, with no `data-v`), and the xlsx XML readers' `[^>]*`
(another input; XML part writers do not put a raw `>` in an attribute).

## Tests

- `tests/vue/test_cellTags.ts`: the patterns and `tagAttributes` on plain, line-break, `xml:space`, quoted-format and
  attribute-looking text; a generated property over SheetJS tables (line breaks, quoted number formats, a merge): every
  cell is read, and every pass (headings, notes, hidden columns, sparklines, cell spans, row bounds) gives the same table
  for a sheet with line breaks as for the same sheet with each line break swapped for a character that holds no `>`,
  swapped back after; and generated cells captured whole, attributes and content (moved here from test_rowBound).
- Each site gets a case with a line-break cell.

## Verification

- The demo before and after: letters, notes, hidden columns, a merged line-break cell, SPARKLINE beside line breaks.
- A throwaway harness runs the old passes beside the new ones over generated tables without line breaks and compares
  whole outputs.
