# Read the sheet layout back from an .xlsx (#1197, last item of #1196)

Merged cells (#1205) and hidden rows and columns (#1182, through SheetJS) are already read. Column widths, row
heights, the sheet's default row and frozen panes are written by the download (#1301, #1338) but not read back.

## What is read

From each worksheet part, only `<worksheet>`'s direct children, through the shared scanner (`xmlElements`,
`plainXmlMarkup`):

- `<cols>` / `<col min max width customWidth hidden>`: a width when `customWidth` is on (a width Excel writes for a
  styled column at the default is not one set by hand), hidden when `hidden` is on.
- `<sheetData>` / `<row r ht customHeight hidden>`: a height when `customHeight` is on, hidden when `hidden` is on.
  A row written without `ht` takes the default row's height.
- `<sheetFormatPr defaultRowHeight customHeight zeroHeight>`: every row the file does not write takes the default row:
  its height when `customHeight` is on, hidden when `zeroHeight` is on.
- `<sheetViews>` / first `<sheetView>` / `<pane>`: `state="frozen"` or `"frozenSplit"` freezes `ySplit` rows and
  `xSplit` columns below and right of the view's top-left cell. A split pane (any other state) is not kept, and the
  reply says so.

For an .xlsx or .xlsm, these replace the hidden rows and columns SheetJS read, so one reader decides each row and
column. An .xls or .ods keeps what SheetJS reads.

## Units

The model holds pixels. Excel stores a width in characters of the default font's digit (7 px for Calibri 11), and a
height in points. Pure functions in `src/core/excelUnits.ts`, both directions:

- width to pixels: ECMA-376 §18.3.1.13, `Truncate(((256 * width + Truncate(128 / 7)) / 256) * 7)`;
  pixels to width: the download's existing rounding to 1/256 of a character.
- points to pixels: `points * 4 / 3`, rounded to whole pixels; pixels to points: `px * 0.75`.

A size that comes to 0 pixels is hidden, as Excel treats a zero width or height; one past the model's largest is
capped there.

## Download change

Under a default row with a height, the download writes every row outside it at the ordinary height. Those rows are
now written without `customHeight`, so the file says they follow their content, and they read back as rows without a
height instead of rows set to 15 points.

## Proof

- Round trip over generated workbooks: widths, heights, hidden spans past the used range, default rows, freeze; the
  layout read back equals the layout written.
- Real files (IronCalc's fixtures): Excel-saved (widths, heights, freeze), openpyxl (`frozenSplit`), Google Sheets
  (decimal splits, a custom default row), LibreOffice (custom row heights), a split pane.
- Old and new import give the same sheets on generated files without layout, and the same hidden entries on files
  with hidden rows and columns only.
- Conversions tested in both directions, and against Excel's pixels for known widths.
- The card draws an opened file with its widths and freeze (browser check).
