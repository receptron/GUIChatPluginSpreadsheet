# Opening an .xlsx keeps its cell styles (#1535)

Part of #1522.

## Problem

The Download writes each cell's style `s` into the .xlsx (`withCellStylesXml`). Opening the file
again (`xlsx: {file}`) drops every style and the reply says "Cell styles (fonts, fills, borders) are
not kept". A fill that marks a model's input cells is a convention its reader relies on.

## Ground truth

- The Download round trip: every `s` written reads back equal, as `readCellStyle` reads it, styled
  blank cells included. Checked over generated sheets with a printed seed and an env var to rerun it.
- A workbook openpyxl writes (pinned with `uv run`) with Excel's own style shapes: bold and italic
  with `val`, RGB and theme colours, solid and patterned fills, each border line, each alignment,
  wrapping, a font of another face and size, and a row and column style. What openpyxl reads back
  is recorded beside it.
- ECMA-376 Part 1 §18.8 (fonts, fills, borders, cellXfs, alignment).

## Design

- `xlsxStyleImport.ts` (pure): each `<cellXfs>` format of styles.xml as a `CellStyle` (bold, italic,
  RGB font colour, solid RGB fill, the borders a style here draws, alignment and wrapping), with the
  parts it sets that a style here cannot hold: a font face or size other than the workbook's
  default, a theme or indexed colour or a pattern, another border line or a diagonal, other
  alignment (justify, indent, rotation…).
- `xlsxCellStyleImport.ts` (pure): each worksheet's written cells (`<c s>`, read the way the
  protection import reads them) take their format's style. A styled blank cell, which SheetJS does
  not load, is added to the grid while the grid stays within the per-sheet cell limit and the sheet
  was not cut short; otherwise it is left out and counted. A row's or column's own style, which
  reaches cells the file does not write, is not kept and is named.
- The reply: the xlsx sentence says cell styles are kept, and one sentence names what was not kept,
  by kind, with the sheets it was on.
- Bounds: the scans are the linear `elementsOf` walks the other importers use; the lists read are
  capped; the grid only grows within `MAX_XLSX_CELLS`.

## Out of scope

- .ods and .xls styles (other formats).
- Named cell styles (`cellStyles`), themes, gradient fills and rich text runs within a cell.
