# Opening an .xlsx keeps its hyperlinks and names its print settings (#1540)

Part of #1522.

## Problem

Opening an .xlsx (`xlsx: {file}`) drops cell hyperlinks and print settings, and the reply's "Not kept"
list names neither. A link to a source document or a print area set for a report is lost silently.

## Ground truth

- A workbook openpyxl writes (pinned with `uv run`): links to a URL on text and on a number, a link to
  a place in the workbook, a link on a formula and on a blank cell; a print area, print titles,
  landscape orientation and a header; a sheet with only openpyxl's default margins. What openpyxl reads
  back is recorded beside it.
- ECMA-376 Part 1 §18.3.1.47 (hyperlink), §18.2.5 (`_xlnm.Print_Area`, `_xlnm.Print_Titles`),
  §18.3.1.63 (pageSetup), §18.3.1.46 (headerFooter), §18.3.1.70 (printOptions).

## Design

- `xlsxHyperlinkImport.ts` (pure): each link SheetJS reads onto a cell (`l.Target`, `#Sheet!A1` for a
  place in the workbook) on a cell holding text, a number or a logical becomes
  `=HYPERLINK(target, value)`, its number format and style kept. That formula shows the same value
  and opens the same link here and in Excel, and the Download writes it back as it is. A link on a
  formula, a blank, an error, past the cells loaded, or with a target longer than a formula's string
  can hold is named in the reply's "Not kept" list with its cells. Excel's per-sheet link limit
  bounds the links kept.
- `xlsxPrintSettings.ts` (pure): the workbook's print areas and print titles, and the sheets whose
  page setup asks for more than a plain page (landscape, a scale or fit to page, page breaks, a header
  or footer, gridlines or headings), are named in the "Not kept" list as "print settings (…)". Page
  margins alone are not named, since every producer writes its own defaults and naming them would
  flag every file.
- A workbook here has no print settings, so they are reported, not kept.

## Out of scope

- A link's tooltip (HYPERLINK has no place for it).
- Print settings in the model.
