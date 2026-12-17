# Workbook features

What the card does, what a workbook holds besides its cells, and what a reply can work out from it.

## Working on the card

This plugin provides a full-featured spreadsheet component with:

- Excel-like cell editing with formula support: every function [agentcalc](https://github.com/receptron/agentcalc) registers, listed by category in its [functions page](https://github.com/receptron/agentcalc/blob/main/docs/functions.md)
- Multi-sheet support: the tab bar adds, renames (double-click), deletes and reorders (drag, or the tab's menu) sheets. A rename rewrites every formula that names the sheet, quoted names and 3-D spans included; a delete turns references to the sheet into `#REF!`, and a 3-D span through it loses that sheet, as Excel does
- Rows and columns: right-click a row number or a column letter to insert rows above or below (columns left or right) or delete them; with a selection covering the one clicked, as many as are selected. Every formula on every sheet follows, ranges grow or shrink, and a reference to a deleted cell becomes `#REF!`, with merged cells, legacy array formulas, conditional formats, pivots and data tables moving too, as Excel does
- Excel file export (.xlsx), and opening an .xlsx, .xls or .ods file as a workbook
- CSV and TSV import (a tool call loads a file or its text into a sheet) and CSV export of the shown sheet; JSON and JSON Lines import, flattened as pandas json_normalize
- Saving to the host's artifacts area, with cell edits written back
- Paste a block of cells copied from Excel or Sheets (Ctrl/Cmd+V), fill down / right (Ctrl/Cmd+D, Ctrl/Cmd+R) with relative references moved, and fill series from a selection as Excel's AutoFill continues it: numbers, dates, date text in its own form, day and month names, quarters (`Qtr1`), and text with a number (`Product 1`, `1st Period`)
- A paste from Excel or Sheets reads the table they put on the clipboard, so a number keeps its full value and its format (`$1,234.57` pastes as 1234.5678 in `"$"#,##0.00`), a date stays a date, and text such as `007` stays text; a Sheets formula pastes as a formula with its references moved to where it lands (`=R[-1]C*2` from Sheets' clipboard is `=B4*2` in B5), an Excel formula as its value
- Find and replace on the card: find matches the shown text or a formula; while the replace bar is open, find and replace both work on what a cell stores (a constant or a formula, never a formula's result), with match case and entire cell options. A formula a replace would leave unreadable is left as written, and a replace is undone like any edit
- Undo and redo of cell edits and saved column widths on the card (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y, and buttons), each step saved like an edit; the history is cleared when the file changes underneath, or when a sheet tab or a pivot's fields are changed, which no cell step can undo
- UI in 8 languages, following the host's locale
- Cell formatting and styling
- A number with no format, or in General, shows as a standard-width Excel column shows it: at most 11 characters, or 6 digits in scientific form and 5 once the exponent reaches 99 in size (`0.333333333`, `1.23457E+11`, `1.2346E+99`). The stored value and the reply keep every digit, and copy carries the text the card shows

## Cell styles

A cell takes an optional `s` beside `v` and `f`, saved with the workbook, drawn on the card and written to the Excel download:

```json
{ "v": "Total", "s": { "bold": true, "fill": "#FFF2CC", "align": "right", "border": { "top": "thin" } } }
```

- `bold`, `italic`, `wrap` (long text onto several lines): `true` or `false`. `"bold": false` takes the bold off the first row.
- `color` (text) and `fill` (background): `#RRGGBB`, `#RGB`, or one of the eight colour names a format code takes: black, white, red, green, blue, yellow, cyan, magenta, drawn in Excel's values for them.
- `align`: `left`, `center`, `right` or `justify` (which wraps, as in Excel). `valign`: `top`, `middle` or `bottom`.
- `border`: `thin`, `medium`, `thick` or `double` for all four sides, or an object giving one per side: `{"top": "thin", "bottom": "double"}`.
- `font`: a face name, such as `"Arial"` or `"MS Pゴシック"`: letters, digits, spaces, `-`, `_` and `.`, up to Excel's 31 characters, without an `_xHHHH_` sequence, which an .xlsx reads as a coded character. A face the browser lacks is drawn in the card's own sans-serif face; the style keeps the name, and the download writes it.
- `size`: points, 1 to 409 as in Excel; fractions such as `10.5` too. A row with a height of its own (see [Sheet layout](#sheet-layout)) cuts text larger than it holds, as Excel does; other rows grow to fit it.
- `underline`: `single`, `double`, or `none` (which a run of rich text uses to take off its cell's). `strike`: `true` for strike-through.
- `indent`: whole levels, 0 to 250, each the width of a character, from the left, or from the right for right-aligned text. A cell with an indent and no `align` is drawn left-aligned, numbers too, as Excel's indent aligns it.
- `rotate`: the text's rotation as Excel stores it (ECMA-376 `textRotation`): 1 to 90 degrees counter-clockwise, 91 to 180 clockwise by the value less 90, or 255 for text stacked one character above the next. The card draws stacked text and quarter turns as vertical text, which the row grows to fit; another angle turns the text without growing the row.

```json
{ "v": "Revenue", "s": { "font": "Calibri", "size": 14, "underline": "single", "indent": 1 } }
```

A part that cannot be read (a colour name outside the list, an unknown key) is left out, the rest of the style is drawn, and the reply to the tool call names it. A value the reply quotes back, here or in any other note or error, keeps its first characters, never splitting one, and ends `… [N more characters]` when cut, so a long value cannot make the reply long. A cell's number format colour (`#,##0;[Red]-#,##0`, `[Blue]`, `[Color10]`) draws its value in the colour of the section it is shown with, over the style's text colour, as in Excel; text takes the colour of the format's text section. On the dark theme black, red and blue text on the card's own background is drawn lighter to stay readable; on a fill, colours are drawn as written, and a fill with no text colour gets black or white text, whichever reads on it. Editing a cell's value on the card keeps its style.

### Rich text

A text cell can hold runs of differently styled text, as Excel's and Google Sheets' rich text does: `runs` beside `v`, each run its text `t` and the font parts `s` it sets (`bold`, `italic`, `underline`, `strike`, `color`, `font`, `size`):

```json
{
  "v": "Note: check Q3",
  "runs": [
    { "t": "Note: ", "s": { "bold": true } },
    { "t": "check Q3", "s": { "color": "red" } }
  ]
}
```

- `v` keeps the whole text, so formulas, search, sorting and CSV read it as plain text, as in Excel.
- A run's parts are laid over the cell's style `s`, as Google Sheets' text format runs are: a part the run leaves out is the cell's, and `"bold": false` or `"underline": "none"` takes the cell's off for that run. A run without `s` is in the cell's own font.
- The runs are drawn only while their texts join to the cell's text: `v` itself, or, for a text that would read as a number, date or formula, the `="…"` formula it is kept as. A conditional format's colour, bold and italic, and a number format's colour (`[Blue]@`), draw over every run, as they draw over the cell's own style. Runs that split one character (the halves of an emoji) are drawn as the plain text. So are the cells past the card's limit on drawn runs (`MAX_DRAWN_RUN_HTML` characters of spans, in sheet order), in their own style, so a sheet of many cells sharing long runs still renders. Typing over the cell on the card replaces its runs with the plain text typed, as in Excel; an edit that sets only the cell's style or number format keeps them; runs that no longer join to the text are not drawn, and the reply names them.
- A run part that cannot be read, or a key that is no font part, is left out and named, as for `s`.

## Merged cells

A sheet takes an optional `merges` list beside `name` and `data`: blocks of cells joined into one, as Excel's Merge & Center joins them, each an A1 range on the sheet itself.

```json
{"name": "Report", "data": [[{"v": "Quarterly sales", "s": {"bold": true, "align": "center"}}], ...], "merges": ["A1:D1"]}
```

- The block shows its top-left cell's value; its other cells are blank, and formulas read them as blank (`=COUNTA(A1:D1)` is 1). A value written in a covered cell is dropped, as Excel keeps only the top-left value, and the reply says which cells lost theirs.
- A range of one cell, a range off Excel's grid, or a block overlapping an earlier one is not merged, and the reply says why.
- The card draws each block as one cell. The arrow keys move the cell editor into a block at its top-left cell and out of it past its far edge, as in Excel. Sorting and filtering move or hide single rows, so on a sheet with a block merged across rows the column letters do not sort and no filter buttons are drawn.
- Download to Excel writes the merges, so Excel opens the file with the same blocks merged, and opening an .xlsx file reads its merges back (a value Excel kept in a covered cell is dropped, as above).

## Conditional formats

A sheet takes an optional `conditionalFormats` list beside `name` and `data`, saved with the workbook, drawn on the card over each cell's style and written to the Excel download as Excel conditional formats:

```json
{"name": "Stores", "data": [...], "conditionalFormats": [
  {"range": "A2:A7", "type": "formula", "formula": "=$C2<$B2", "style": {"fill": "#FFC7CE", "color": "#9C0006"}},
  {"range": "C2:C7", "type": "dataBar"},
  {"range": "D2:D7", "type": "colorScale"}
]}
```

- `range`: A1 on the sheet itself (`B2:D20`, `C5`, `B:B`).
- `type`: `cellValue` (`operator` `>` `>=` `<` `<=` `=` `<>` `between` `notBetween`, `value`, `value2`; a value may be a formula such as `=$B$1`), `formula` (written for the range's top-left cell; relative references move cell by cell as in Excel), `containsText` (`text`, any case), `top` / `bottom` (`rank`, 10 when left out; `percent`), `aboveAverage`, `belowAverage`, `duplicate`, `unique`, `colorScale` (`colors`: two or three, red-yellow-green when left out; `stops`), `dataBar` (`color`, `min`, `max`), `iconSet` (`icons`, `stops`, `reverse`, `showValue`).
- A threshold (`stops`, `min`, `max`) is `{"type": "min"}`, `{"type": "max"}`, or `{"type": "number" | "percent" | "percentile", "value": 50}`; percent is of the way from the lowest to the highest number, percentile is PERCENTILE.INC. A colour scale defaults to lowest, 50th percentile, highest; a data bar to lowest and highest. Thresholds run low to high: `min` only first, `max` only last, two of one kind ascending; a scale whose stops come out high to low once valued is not drawn.
- A highlight rule's `style` sets any of `fill`, `color`, `bold`, `italic`.
- An icon set draws one of Excel's icon sets at the left of each number of its range: `icons` is `3Arrows`, `3ArrowsGray`, `3Flags`, `3TrafficLights1` (when left out), `3TrafficLights2`, `3Signs`, `3Symbols`, `3Symbols2`, `4Arrows`, `4ArrowsGray`, `4RedToBlack`, `4Rating`, `4TrafficLights`, `5Arrows`, `5ArrowsGray`, `5Rating` or `5Quarters`. `stops` holds one threshold per icon above the lowest, low to high, each `{"type": "number" | "percent" | "percentile", "value": 67}`, with `"gte": false` for `>` instead of `>=`; left out, the bands are Excel's equal percents (33 and 67 for three icons, 25, 50 and 75 for four, 20 to 80 for five). As in Excel, a number takes the icon of the highest threshold it reaches, the lowest icon below them all. `"reverse": true` turns the icons over, `"showValue": false` shows the icon only. The download writes it as Excel's `iconSet` rule: `{"range": "D2:D20", "type": "iconSet", "icons": "3Arrows", "stops": [{"type": "percent", "value": 33}, {"type": "percent", "value": 67}]}`.

Rules are taken in Excel's order: the first in the list has the highest priority, every rule that holds draws, and where two set the same part the higher one wins. `"stopIfTrue": true` keeps every lower rule off a cell the rule holds for. A rule draws over the cell's own style, and its text colour over the number format's colour. Formula, cell-value and text rules are answered by the engine, workbook functions included; TRUE or a number other than zero holds. Blank cells compare as zero and text above every number, as in Excel; the numeric rules (top/bottom, averages, scales, bars) count only numbers. A rule that cannot be read is left out, the others still draw, and the reply to the tool call names it. A rule whose formula Excel could not read (a LAMBDA, say) is drawn on the card but left out of the download.

## Notes on cells

A sheet takes an optional `notes` list, saved with the workbook, shown on the card and written to the Excel download:

```json
"notes": [{"cell": "B3", "text": "Growth rate from the 2024 annual report, p. 12", "author": "Analyst"}]
```

- `cell` is one cell of that sheet (`B3`, `$B$3`); `text` is the note; `author` is optional. One note per cell: a second note on the same cell is left out.
- The card marks a noted cell with a red corner, as Excel marks a note, and shows the note on hover (after the reason, on an error cell). The cell editor, opened by a click or moved with the keyboard, shows the note of its cell under its inputs. A note on a cell past the sheet's data is not drawn on the card, but it is written to Excel.
- The download writes each note as an Excel note (a legacy comment, hidden until pointed at), with its author.
- Asking the tool to `explain` a cell ends its explanation with the cell's note, so a note a person wrote in the saved file can be read back.

A note that cannot be read (a range or another sheet's cell, empty text) is left out, the others are kept, and the reply names it. Since notes sit beside the cells, not in them, editing a cell's value keeps its note. Inserting or deleting rows or columns moves a note with its cell, deleting its row or column removes it, and an insert that would push a note past the sheet's last row or column is refused, as for written cells.

## Data validation

A sheet takes an optional `validations` list, saved with the workbook, applied by the card's editor, checked in the reply and written to the Excel download as Excel data validation:

```json
{"name": "Inputs", "data": [...], "validations": [
  {"range": "B2", "type": "list", "values": ["Low", "Base", "High"], "message": "Pick a scenario"},
  {"range": "B3", "type": "decimal", "value": 0, "value2": 1, "error": "A rate from 0 to 1"},
  {"range": "B4", "type": "checkbox"}
]}
```

- `range`: A1 on the sheet itself (`B2:B20`, `C5`, `B:B`). A cell takes one rule, as in Excel: a rule overlapping an earlier one is left out.
- `type`: `list` (`values`, texts and numbers, or `source`, a range such as `=$F$2:$F$5` or `=Lists!A1:A5`), `checkbox` (TRUE or FALSE), `wholeNumber`, `decimal`, `date`, `textLength` (`operator` `between` (the default) `notBetween` `=` `<>` `>` `>=` `<` `<=`, `value`, `value2`; a bound is a number or a formula such as `=$B$1` or `=DATE(2025,1,1)`), `custom` (`formula`, written for the range's top-left cell; relative references move cell by cell as in Excel).
- `message`: shown in the editor when the cell is picked. `error`: shown when a value is refused.
- `reject`: `true` (the default, Excel's Stop) refuses a value the rule does not allow; `false` (Warning) saves it and flags it.
- `allowBlank`: `true` (the default, Excel's Ignore blank) lets a blank pass; `false` refuses one, except under a custom formula, which decides for itself.

The editor offers a dropdown for a list cell and a checkbox for a checkbox cell, and checks a typed value before saving it. A list compares without case and without wildcards, as Excel's does. Rules are answered by the engine, workbook functions included; TRUE or a number other than zero lets a value in, and an error refuses it. A cell whose value already breaks its rule is circled on the card with the rule's error as its tooltip, and the reply to the tool call names it. A rule that cannot be read is left out, the others still apply, and the reply names it. A rule Excel could not hold (a formula it lacks, a list item with a comma or a quote, a list longer than Excel's limit) applies on the card but is left out of the download. A list source with relative references is read cell by cell, for the dropdown as for the check, as in Excel. Inserting or deleting rows or columns moves a rule's range, formulas and source with their cells (a rule whose every cell is deleted goes), and renaming or deleting a sheet rewrites the formulas and sources that name it. On a protected sheet (see [Sheet protection](#sheet-protection)), a locked cell's dropdown and checkbox are shown disabled and save nothing, as its fields do.

## Sheet layout

A sheet takes optional `columns`, `rows` and `freeze` beside `name` and `data`, saved with the workbook, drawn on the card and written to the Excel download:

```json
{"name": "Sales", "data": [...],
 "columns": [{"column": "A", "width": 180}, {"column": "B:M", "width": 72}, {"column": "O", "hidden": true}],
 "rows": [{"row": "5:6", "hidden": true}, {"row": 1, "height": 32}],
 "freeze": {"rows": 1, "columns": 1}}
```

- `columns`: entries naming a column or span (`"C"`, `"C:E"`) with a `width` in pixels (at most 1790) and/or `hidden`.
- `rows`: entries naming a row number or span (`5`, `"5:9"`) with a `height` in pixels (at most 545) and/or `hidden`.
- `freeze`: how many top `rows` and left `columns` stay in view while the table scrolls. The card keeps the first row in view whatever the sheet freezes, as it always has.
- `level` and `collapsed` on a `rows` or `columns` entry: the outline level Excel's Group gives it (1 to 7, 0 for none; `groupRows` and `groupColumns` raise it, and a later entry's `level: 0` or `collapsed: false` clears an earlier one's), and the mark Excel puts on the row below, or the column right of, a group shown collapsed, whose own rows or columns are `hidden`. Both go through an .xlsx as `outlineLevel` and `collapsed`, with `<sheetFormatPr>`'s `outlineLevelRow` and `outlineLevelCol`. The card does not draw the outline.
- `hidden` on a sheet: `true` hides it as Excel's Hide does, `"veryHidden"` as only VBA shows it again (`src/core/sheetVisibility.ts`). It goes through an .xlsx as `<sheet state>`; a workbook whose every sheet is hidden is written with its first sheet shown, and `setSheet` or `deleteSheet` leaving no shown sheet is refused. The card still shows a hidden sheet.

A later entry wins over an earlier one for what it sets, so `{"row": "2:9", "hidden": true}` then `{"row": 5, "hidden": false}` hides every row from 2 to 9 but 5. The card leaves hidden rows and columns out of the table, draws a row at its height (a row shorter than its text cuts the text, as Excel does), and starts the columns at their widths (a column without one is sized to its content). Dragging a column letter's edge saves the width into `columns`, replacing the column's own width entry, and a double-click on the edge drops that entry; neither is saved on a protected sheet, and both can be undone. Find and the selection's figures skip hidden rows, as they skip the rows a filter hides. A copy of the selection keeps hidden rows, as Excel copies rows hidden by hand, but while a filter is on it leaves out every hidden row, as Excel copies only the rows that show on a filtered sheet. The arrow keys move the cell editor past hidden rows and columns, as in Excel. A merged cell narrows to the columns of its block that show; a hidden row that cuts a block merged across rows is still drawn on the card (SUBTOTAL still leaves it out), as sorting and filtering leave such a block whole. SUBTOTAL 101–111 and AGGREGATE's options 1, 3, 5 and 7 leave the hidden rows out of their totals; SUBTOTAL 1–11 count them, as Excel counts rows hidden by hand, and no hidden column is ever left out. The rows a filter hides are another matter: every SUBTOTAL leaves them out, 1–11 included (see [Filter views and slicers](#filter-views-and-slicers)), and so are the rows hidden by hand below the header while the sheet filters. Inserting or deleting rows or columns (the heading menu or the edit ops) moves the entries with the cells, as a formula's ranges move: rows inserted inside an entry's span join it, ones inserted at its first row or above push it down, and an entry whose rows are all deleted goes; `freeze` grows with rows or columns inserted at or above its line and shrinks with frozen ones deleted. An entry that cannot be read is left out and the reply to the tool call names it.

## Sheet protection

A sheet takes an optional `protection` beside `name` and `data`, as Excel protects a sheet: every cell is locked except those in its `unlocked` ranges.

```json
{"name": "Calculator", "data": [...], "protection": {"unlocked": ["B1:B3"]}}
```

- `true` locks every cell; `false` or leaving it out leaves the sheet unprotected.
- `unlocked`: ranges A1 on the sheet itself (`B2:B9`, `D4`, `B:B`), or one range alone. A Google Sheets protected sheet with "except certain cells" is the same model.
- On the card, a locked cell can still be selected and its value or formula read in the cell editor, which says why it will not save; an unlocked cell is edited as usual. Undo and redo do not write over a cell locked since the edit: the step is dropped with the rest of the history, as Excel clears its undo list when a sheet is protected. Find & Replace leaves a locked cell as written and says how many it left. The workbook's own data (Edit data) is not restricted: removing `protection` there unprotects the sheet, as Excel's Unprotect Sheet does without a password.
- Inserting or deleting rows or columns is refused on a protected sheet, from the heading menu and from edit ops alike, unless `allow` lists the action: `"allow": ["insertRows", "deleteRows", "insertColumns", "deleteColumns"]`, Excel's Protect Sheet options. A delete is still refused while a deleted cell of the sheet's grid is locked, as in Excel. Unlocked ranges move with their cells when rows or columns are inserted or deleted, as conditional formats do.
- The pivot field editor on a protected sheet shows the pivot's fields but refuses a change, saying why, unless `allow` lists `"pivotTables"` (Excel's "Use PivotTable & PivotChart" option); the download writes that option. Tool calls still change pivots.
- Tool calls write any cell. Protection keeps the person from typing over a model's formulas; it is not a security boundary, and neither is Excel's without a password.
- A range that cannot be read is left out and named in the reply, and the sheet stays protected, so a typo locks an input rather than unlocking the sheet. The Excel download unlocks at most `MAX_UNLOCKED_CELLS` (`src/core/unlockedCells.ts`) cells per sheet (and stops reading ranges that only repeat cells already listed), and the reply says when it cut the ranges short.

## Tables and defined names

A sheet takes optional `tables` and `names` beside `name` and `data`, saved with the workbook: Excel tables, which formulas read by structured references such as `Sales[Amount]`, and the names of Excel's Name Manager.

```json
{"name": "Data", "data": [...],
 "tables": [{"name": "Sales", "range": "A1:C10", "totalsRow": true}],
 "names": [{"name": "TaxRate", "refersTo": "=Inputs!$B$1"}]}
```

How formulas read them is the engine's, in agentcalc's [Tables and structured references](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#tables-and-structured-references) and [Defined names](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#defined-names). The plugin adds:

- The reply to the tool call lists each table with its range and columns, and each name with what it refers to (a long list up to a cap, then how many more), so an agent writes structured references with the column names the header row really gives.
- It also lists the tables and names that cannot be used, with why. A table or name refused outright leaves its structured references and formulas showing `#NAME?`; of two with the same name (and, for names, the same scope), the first is kept and used. A name that refers to itself, other than a LAMBDA calling itself, is listed too, and formulas using it show `#REF!`.
- `explain`, `dependents` and `precedents` follow a formula through its names.
- Download to Excel writes tables as Excel tables and names to the Name Manager, and opening an .xlsx file reads them back (see [Import and export](import-export.md)).

## Pivot tables

A sheet takes an optional `pivots` list beside `name` and `data`, saved with the workbook. Each pivot is drawn at its cell by calculating `PIVOTBY` over its source (`GROUPBY` when it has no column fields), so it recalculates whenever the source changes:

```json
{"name": "Report", "data": [...], "pivots": [
  {"source": "Data!A1:E500", "at": "B2", "rows": ["Region", "Product"], "columns": ["Quarter"], "values": [{"field": "Sales", "function": "SUM"}]}
]}
```

- `source`: a range whose first row names the fields, on any sheet (the pivot's own when no sheet is named). Blank rows and columns at its edges are trimmed, so the range may reach past the data.
- `at`: the pivot's top-left cell on its sheet. It must be empty; a table that would cover written cells shows `#SPILL!`, as any spill does.
- `rows` (at least one) and `columns` (optional): field names, matched to the header without regard to case. A field holding dates may be grouped, as Excel's Group does: `{"field": "Date", "group": "quarter"}` shows each date as its group's label, the year (`2024`, a number), the quarter (`"2024-Q1"`) or the month (`"2024-01"`), so its rows are summed together. The year stays in every label, as pandas' `Grouper(freq="QS")` keeps it (Excel's Months alone would put every January together). A cell that is not a date serial (text, a blank, a number no date has) stays as it is, an item of its own.
- `values` (at least one): `field` and `function`: `SUM` (when left out), `COUNT`, `COUNTA`, `AVERAGE`, `MAX`, `MIN`, `PRODUCT`, `MEDIAN`, `STDEV.S`, `STDEV.P`, `VAR.S` or `VAR.P`. Each value field takes its own function, as in Excel's value field settings: `[{"field": "Sales", "function": "SUM"}, {"field": "Price", "function": "AVERAGE"}]` draws the sum of Sales beside the average of Price under each column item. A field may be given twice with two functions.
  - `showAs` (optional) shows each cell as a share of a total, as Excel's Show Values As does: `percentOfGrandTotal` (the cell over the grand total), `percentOfColumnTotal` (over its column's total) or `percentOfRowTotal` (over its row's total). Each is the field's function over the cell's source rows divided by it over the total's rows, so subtotals and grand totals are shares too (a grand total row of `percentOfColumnTotal` is 1). Without column fields the column total is the grand total and a row's total is the row itself. Shares are fractions (`0.25`); format the area as a percentage to see `25%`.
  - `showAs` may also compare each cell with other items of a base field, named by `baseField` (one of the pivot's row or column fields): `runningTotalIn` adds the cell to those of the base field's earlier items, starting again under each outer item; `differenceFrom` subtracts the value of the base item, and `percentDifferenceFrom` gives the cell over it less 1, the base item named by `baseItem` (one of the field's items, `"(previous)"` or `"(next)"`): `{"field": "Sales", "showAs": "differenceFrom", "baseField": "Month", "baseItem": "(previous)"}`. A cell with no value or no base value, the base item's own cells, and the totals the comparison cannot reach (the subtotals of fields before the base field, the grand total on its axis) are blank; a base of 0 under `percentDifferenceFrom` is `#DIV/0!`. `GETPIVOTDATA` on such a field answers `#N/A`. The details are agentcalc's `PIVOTSHOWAS` in its [Lookup & Reference](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#lookup--reference) section.
- `filters` (optional): report filters, as Excel's Filters area: `[{"field": "Year", "items": [2024]}, {"field": "Region"}]`. Only source rows whose field holds one of the `items` (as the cells hold them, text matched without case) are counted; `items` left out keeps every item. A field is in one of rows, columns and filters. The filters are shown above the table, one row each with the field and the kept item, `(複数のアイテム)` for several or `(すべて)` for all, then a blank row; the anchor is the top-left of the filter rows. Filters that keep no source row draw `#VALUE!`.

The layout is PIVOTBY's with field headers shown, a subtotal for every row and column field but the last, and grand totals, so a pivot's cells are what the matching PIVOTBY formula answers, with one exception: with column fields and several value fields, PIVOTBY leaves its grand-total columns blank, and the pivot draws them as an Excel PivotTable does, each value field's total over the row. The stored cells never hold the pivot: the anchor stays empty in the saved workbook. A pivot that cannot be read, or whose cell holds something or another pivot's, is not drawn, and the reply to the tool call names it. The reply also names a pivot that draws an error (`#SPILL!`, or `#VALUE!` for a field the header row lacks), with the reason when the stored cells tell it: a source sheet the workbook lacks, or the missing field.

A pivot moves with the cells it names. Inserting or deleting rows or columns moves its source and its cell as a formula's references move; a pivot whose cell is deleted goes with it, and one whose source is wholly deleted keeps `#REF!` as its source, so the reply names it. Renaming the source's sheet rewrites the source; deleting that sheet turns it into `#REF!`.

In the view, a sheet with pivots shows a button for each below the table (`Pivot at H2`). It opens the pivot's fields as Excel's PivotTable Fields pane lays them out: the source's fields (its header row) beside the Filters, Columns, Rows and Values areas. Drag a field into an area, between areas, or back to the fields to take it out; a field moved into Filters, Columns or Rows leaves the other two, and a field dropped on Values is added, so it may be summarised twice. Each value field has a menu of its function. A filter keeps its items while it stays in Filters. A change that would leave no row field or no value field, or take a value's base field off the rows and columns, is refused with a note; a value keeps its Show Values As and base through any move. Each change is saved as any edit is, and the pivot is drawn again.

`GETPIVOTDATA` reads a value out of a pivot by its labels, as in Excel: `=GETPIVOTDATA("Sales", $B$2, "Region", "East", "Quarter", "Q1")`. How it matches fields and items, and when it answers `#REF!`, is in agentcalc's [Lookup & Reference](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#lookup--reference) section.

## Filter views and slicers

A sheet takes optional `filterViews`, `activeFilterView` and `slicers` beside `name` and `data`, saved with the workbook:

```json
{"name": "Orders", "data": [...],
 "filterViews": [{"name": "West by margin", "filters": [{"column": "A", "values": ["West"]}], "sort": {"column": "D", "direction": "descending"}}],
 "activeFilterView": "West by margin",
 "slicers": [{"column": "A", "title": "Region"}]}
```

- A filter view is named filter and sort settings, as Google Sheets' filter views: row 1 is the header, and each filter lists the texts whose rows show, as the cells show them (`""` is a blank cell), with dates in the workbook's own date order (`settings`), else month-first (`03/04/2025`) whatever order the card shows them in, so a view matches the same rows for every reader. Changing the workbook's date order later leaves saved texts as they are; the reply names a kept value no row shows. Picking one above the sheet sets the column filters and sort exactly as setting them by hand would; the data and formulas do not change. The person can save what the sheet shows now under a name, or delete the picked view.
- `activeFilterView` names the view the sheet opens with: its active filter, which the Excel download writes as an AutoFilter.
- The rows a filter hides are left out of every SUBTOTAL (1–11 as well as 101–111) and of AGGREGATE with options 1, 3, 5 and 7, as Excel leaves filtered rows out: on the card the shown sheet's filter, and on other sheets their active view's; in the reply and the CSV and Excel downloads, each sheet's active filter. A filter matches the texts calculated with no row filtered, so a total in a filtered column never decides which rows its own filter hides. While a sheet filters, a row hidden by hand below its header counts as filtered too, as Excel counts every hidden row inside a filtered range (a file keeps no mark of what hid a row): an opened file's filter whose criterion a hidden row meets still leaves that row out of SUBTOTAL 1–11. On a sheet holding a table the download writes, where the file keeps the filter's rows as rows hidden by hand, the download's answers count them as Excel then does.
- A slicer is a row of buttons, one per value of a column, that filters the sheet by that column: a click shows only that value, Ctrl/Cmd-click adds or removes one, and Clear shows them all. It shares the column's filter with the column's filter menu.
- A column's filter menu also edits its condition (`= <> < <= > >=` on one test, or two joined by and/or), as Excel's custom filter: a row shows when its text is ticked or its value meets the condition. Apply on a column with a plain list replaces the list (nothing ticked), as Excel's custom filter replaces its checkboxes; ticking values then adds their rows. A tick, in the menu or on a slicer, keeps the condition, and a value some row shows by meeting it stays ticked. Remove condition turns the column into the list of values that show, so no row changes.
- The reply to the tool call lists each view with how many data rows it shows, names a kept value no row shows, and names a part that cannot be read, which is left out.
- A sheet with cells merged across rows cannot be filtered or sorted (filtering would cut the block), so it opens with no view and shows no view picker or slicers; the reply names its `activeFilterView` as not applied.
- Inserting or deleting columns moves each view's filters and sort, and each slicer, with its column; a filter, sort or slicer on a deleted column goes with it. Rows do not move them: a view names columns only, and row 1 stays the header.
- Excel has no named filter views, so the download keeps only the active filter. Excel's slicers filter a table or a pivot table, so the download writes a slicer only when a table it writes, with its header on row 1, holds the slicer's column (see [Download to Excel](import-export.md#download-to-excel)); other slicers stay on the card, and the reply names them.

## Data tables

A sheet takes an optional `dataTables` list, saved with the workbook: what-if tables drawn into its cells as Excel's What-If Analysis > Data Table draws them, recalculated with the model. Each is laid out as Excel's dialog takes it, `range` being the whole block selected, formulas and the values to substitute included:

```json
{"name": "Loan", "data": [...], "dataTables": [{"range": "C2:D5", "columnInput": "B3"}]}
```

- `columnInput` only: values down the block's first column (C3:C5), formulas along its first row from the second cell (D2, E2, …). Each result is the formula above it, calculated with the value on its left written into the input cell.
- `rowInput` only: values along the first row, formulas down the first column.
- Both: one formula in the block's top-left cell; each result is it calculated with the value above written into `rowInput` and the value on the left into `columnInput`.

Input cells are on the table's sheet and outside its block, as Excel requires; the input cell keeps its own value everywhere else. The result cells must be blank in the stored workbook, which never holds the results. Each result is calculated on a copy of the workbook, so it is what the formula shows once that value is typed in; inside those calculations no data table is drawn, so a table never reads results. A table holds at most 1,024 results, and a workbook's tables take at most 256 calculations (one per value, or one per pair with two inputs). A table that cannot be read, whose result cells hold something, that overlaps a table before it, or that would go past that bound is not drawn, and the reply to the tool call names it. Inserting or deleting rows or columns moves a table's block and input cells; a table whose block is deleted goes with it.

## Scenarios

A sheet's `scenarios` keeps named sets of values for cells on that sheet, as Excel's What-If Analysis > Scenario Manager does:

```json
{ "name": "Model", "data": [...], "scenarios": [
  { "name": "Low rate", "values": { "B2": 0.04 }, "comment": "fixed for five years" },
  { "name": "Short term", "values": { "B2": 0.06, "B3": 180 } }
] }
```

Each scenario has a name, unique on the sheet whatever its case, the cells it changes (up to 32, each one cell on the sheet, `$` and case ignored) with a number, text or `true`/`false` for each, and an optional comment. A text value is written as if typed into the cell, so `"007"` reads as 7, as in Excel's dialog. The sheet's cells keep their own values: a scenario is not shown in the cells. To see what a scenario gives, ask for a `scenarioSummary` (see [Workbook functions](#workbook-functions)); to show one, write its values into `data`. A scenario that cannot be read is left out and the reply says why. Inserting or deleting rows and columns moves the changing cells, and the value of a deleted cell is dropped. The Excel download writes Excel's scenarios, and opening an .xlsx reads them back; a value saved as text that reads as a number comes back as that number.

## Workbook functions

A workbook can define functions of its own, for an analysis no built-in function does. Each sheet may carry an optional `functions` list; a function defined on any sheet is callable from every sheet of that workbook:

```json
{
  "name": "Data",
  "functions": [
    {
      "name": "MOVING.AVG",
      "params": ["values", "n"],
      "body": "const xs = values.flat().filter((v) => typeof v === 'number'); const tail = xs.slice(-n); return tail.reduce((a, b) => a + b, 0) / tail.length;"
    }
  ],
  "data": [[{ "v": 100 }, { "v": "=MOVING.AVG(A1:A30, 7)" }]]
}
```

- A function body is JavaScript, run by the engine in QuickJS with limits on time, memory and size, and without regular expressions. What a body may do, how its arguments arrive and what its return becomes are in agentcalc's [A workbook's own functions](https://github.com/receptron/agentcalc/blob/main/docs/engine.md#a-workbooks-own-functions).
- A name is letters and digits, parts joined by dots, and cannot be a built-in function's. `presentSpreadsheet` says in its reply which definitions could not be used.
- `presentSpreadsheet`'s reply also lists formula cells that calculate to an error (a few, and how many in all), so an agent can fix a workbook before handing it over: the saved file holds formulas, not results. When some of them only take their error from another (`=A1*2` beside an `=A1` that is `#N/A`), it names the cells the errors start from instead, each with how many others take their error from it: an error is followed into the cells a formula names (cells, ranges, other sheets, whole columns and rows) while they hold the same error. A reference built while calculating (the text `INDIRECT` reads, the cells `OFFSET` lands on) is not followed.
- A circular reference shows `#REF!` in every cell of the loop, as Google Sheets does, and the reply names the loops and their cells (a few of each, then how many more).
- Iterative calculation, Excel's "Enable iterative calculation", is for a model that is circular on purpose: a sheet's `"iterativeCalculation": {"enabled": true, "maxIterations": 100, "maxChange": 0.001}` turns it on for the workbook; the first sheet holding the setting decides it, even one that turns it off. The reply says whether the loops converged and in how many iterations. The setting is saved with the workbook, written to the .xlsx download as Excel's `calcPr iterate`, and read back from an opened .xlsx. How loops are found and iterated is in agentcalc's [Circular references and iterative calculation](https://github.com/receptron/agentcalc/blob/main/docs/engine.md#circular-references-and-iterative-calculation).
- `presentSpreadsheet` takes an optional `explain`, a list of cells (`["Summary!B4"]`; a cell without a sheet name is on the first sheet; at most five). The reply explains each one, which Excel only does by hand with Trace Precedents and Evaluate Formula:
  - its value and its formula;
  - each cell and range the formula names, with its value. Text is in quotes, so a stray space shows. A cell holding a formula shows that formula too, and a range shows its size, how many cells of each kind it holds, its first error and its first values (a range past ten thousand cells says that only the first ten thousand were looked at);
  - what the formula's parts come to: the calls at its top (`=SUM(B:B)/COUNT(B:B)`), or a lone call's arguments that are calculations (`=IFERROR(VLOOKUP(…),0)` shows the VLOOKUP).
    Each part is evaluated alone, in the cell's own place, so `ROW()` and whole columns read as they do there. Nothing inside a LET or LAMBDA is evaluated, since its names mean nothing outside it.
- `presentSpreadsheet` also takes `values`, a list of ranges (`["Dash!A1:C10", "Summary!B2:B20"]`; a range without a sheet name is on the first sheet; at most five, the rest counted). The reply gives each range's calculated values as JSON rows, as Google Sheets' `spreadsheets.values.get` does: `Dash!A1:B3 = [["E",40],["N",40],["W",70]]`. Trailing blank rows and columns are left out and the area named shrinks to match; a blank cell inside is `null`, and a range with nothing in it is said to be blank. Each value is what `readCalculatedRange` gives for the same cell: a number keeps its number when a format shows it as text, a date is its shown text, an error is its code, and a long text is cut as every quoted text in a reply is. A range past two hundred cells gives its size and its first whole rows, and a range that cannot be read (malformed, an unknown sheet, past `readCalculatedRange`'s limit) is answered with why. It reads what a summary, a spilled table or a dashboard shows, which the saved file, holding formulas, does not.
- `presentSpreadsheet` also takes `dependents`, a list of cells (at most five). For each one, the reply names the formula cells that read it, directly or through other formula cells, each with its value and formula and the cell it is reached through: what a change to that cell would move. Excel shows this only by hand, one level of arrows at a time with Trace Dependents. A formula is found through the cells and ranges it names, whole columns and rows and other sheets included. References built while calculating (INDIRECT, OFFSET) are not followed, and a formula that reads only a table's spilled cells, not the cell the table spills from, is not found. The list stops after a thousand cells and says so.
- `presentSpreadsheet` also takes `precedents`, a list of result cells (at most five), the walk the other way, as Excel's Trace Precedents shows it an arrow level at a time. For each one, the reply names the input cells it rests on through any number of formulas: the cells holding a value or blank, on any sheet, each with its value, its note (where a person wrote the input's source) and the formula cell reading it, then the formula cells in between with their values. A formula is followed through the cells and ranges it names, its defined names and table references, and a table's spilled cell (or `A1#`) to the formula it spilled from. A range read whole (`SUM(A1:A10000)`) is listed as one input with its size, its kinds of cells and its first notes, and the formula cells inside it are walked through; a whole column or row is cut to the sheet's data. Cells INDIRECT and OFFSET choose while calculating are not followed, and the formulas calling them are named. A circular reference is walked once and one loop of it named. The walk stops after a thousand formula cells and says so; ten inputs and ten formula cells are listed, the rest counted.
- `presentSpreadsheet` also takes `goalSeek`: up to three requests `{ "cell": "Model!C1", "value": 100, "changing": "Inputs!B1" }`. Each one asks which value of the changing cell makes the formula cell equal the value, as Excel's Goal Seek does. The changing cell must hold a number or be blank: goal seek searches a number line, so a cell holding text or TRUE/FALSE is refused, and `sensitivity` tries listed text or logical values instead. The reply gives the value found, or says plainly that none was found, with the closest value tried and the reason: a limit of calculations or time, a formula that jumps across the value, one that does not change with the cell, or one that is no number. The search starts from the cell's current value. It tries secant steps, then narrows any bracket around the value by regula falsi, and looks farther out and closer in on both sides when there is none. The workbook is not changed: the agent writes the value if it wants it.
- `presentSpreadsheet` also takes `sensitivity`: up to three what-if data tables `{ "cells": ["Model!C1"], "inputs": [{ "cell": "Inputs!B1", "values": [0.04, 0.05, 0.06] }] }`, as Excel's What-If Analysis > Data Table. With one input cell, the reply lists each output cell's value (up to five outputs) for each of the input's values. With two input cells, it gives each output as a grid: a line for each value of the first input, a column for each value of the second. An input cell must hold a value (a number, text or TRUE/FALSE) or be blank, not a formula, and takes up to twenty values: numbers, texts (`["East", "West"]`, for a model that looks a region up) or `true`/`false`, a text starting with `=` refused; an output cell must hold a formula. Each value is written into a copy of the workbook and calculated, so a result is what the workbook shows once that value is typed in. A table stops at its time limit of two seconds and says how many values it left out. The workbook is not changed; a sheet's `dataTables` (see [Data tables](#data-tables)) draws a table into the cells instead.
- `presentSpreadsheet` also takes `scenarioSummary`: up to three `{ "sheet": "Model", "cells": ["Model!B5", "Model!B6"] }`, as Excel's Scenario Manager > Summary. For the sheet's `scenarios` (see [Scenarios](#scenarios)), or for scenarios given with the request by name (`"scenarios": { "Best case": { "B2": 0.04 }, "Worst case": { "B2": 0.07, "B3": "Retail" } }`, read as a sheet's are and refused whole when one cannot be read), the reply gives, as Excel's Current Values column, the changing cells and the result cells (up to thirty-two, on any sheet) with the workbook as it is, then a line for each scenario: its name, comment and values, and the results once those values are written into a copy of the workbook and calculated. A summary stops at its time limit of two seconds and says how many scenarios it left out. The workbook is not changed.
- `presentSpreadsheet` also takes `solve`: up to three requests `{ "objective": "Model!D1", "goal": "max", "changing": ["Inputs!B1:B3"], "constraints": ["Model!E1:E5 <= Model!F1:F5", "Inputs!B1 >= 10", "Inputs!B2 int"] }`, as Excel's Solver. Each one maximises or minimises the formula cell `objective`, or with `"goal": "value"` and `"value"` makes it equal a value, by changing the cells and ranges in `changing` (up to fifty cells, each holding a number or blank).
  - A constraint compares a cell or range (`<=`, `>=`, `=`) with a number, a cell, or a range of the same size, cell by cell; or marks changing cells whole (`int`) or 0 or 1 (`bin`).
  - As in Excel, a changing cell with no lower bound of its own (`cell >= …`, `cell = …`, `bin`) must be 0 or more, unless `"nonNegative": false`.
  - The model is checked for linearity from its values. A linear model is solved exactly by the simplex method, with branch and bound for `int` and `bin` cells: the reply says the values are optimal, or that no values meet the constraints, or that the objective has no limit. Any other model is searched from the cells' current values (an augmented Lagrangian around a Nelder–Mead search) for a local optimum; `int` and `bin` then are refused.
  - The values found are calculated in the workbook once more, and the reply gives the objective there and says whether every constraint is met. A search stops at a limit of calculations or five seconds and says so. The workbook is not changed: the agent writes the values if it wants them. Excel's Evolutionary method is not offered.
  - `"sensitivity": true` adds the figures of Excel's Answer and Sensitivity reports for a linear model with goal `max` or `min`: each constraint row binding or its slack, its shadow price (the objective's change per unit its right side rises, in the objective's own units) and each changing cell's reduced cost (the objective's change per unit the cell is forced up from the bound it sits at), as scipy's `linprog(method="highs")` marginals give them: `Parts!F3 <= Parts!E3 binding, shadow price 12.5; …; reduced costs Plan!B2 0, Plan!C2 0, Plan!D2 -2.5`. A bound written as a constraint (`Inputs!B1 >= 10`) keeps its own row and price. With `int` or `bin` cells, the goal `value`, or a model that is not linear, the reply says there is no report and why. Allowable increases and decreases are not given.
- `presentSpreadsheet` also takes `tornado`: up to three `{ "cell": "Model!B4" }`, a tornado sensitivity that answers "what drives this result?". Every input cell the result rests on (as `precedents` finds them, ranges read whole included) holding a number is moved down and up by `"change"` (default `0.1`, ten per cent; above 0 and at most 1) in turn, the others held at their values, and the reply lists the inputs by swing, how far the result moves between the two, largest first: `Inputs!B1 = 100: 90 gives 3500, 110 gives 4500; swing 1000`. `"inputs": [{ "cell": "Inputs!B3", "low": 800, "high": 1200 }]` gives an input its own low and high, and adds a cell the walk cannot find (one INDIRECT picks). Inputs at 0 are named, since a relative change does not move them, and inputs holding text, a logical or nothing are counted. A run where the result is not a number has no swing and is listed last. Each value is written into a copy of the workbook and calculated, as a data table does; at most forty inputs are moved within two seconds and fifteen listed, the rest counted. The result cell must hold a formula and be a number. The workbook is not changed.
- `presentSpreadsheet` also takes `simulate`: up to two Monte Carlo simulations, which answer "how likely is this result to fall below X?". `{ "cells": ["Model!B5"], "inputs": [{ "cell": "Inputs!B1", "distribution": "normal", "mean": 1000, "sd": 100 }], "trials": 10000, "seed": 42, "below": [2000] }` draws each input from its distribution in every trial (`normal` with `mean`, `sd`; `uniform` with `low`, `high`; `triangular` with `low`, `mode`, `high`; `lognormal` with the underlying normal's `mean`, `sigma`; `discrete` with `values` and `probabilities` summing to 1; `gamma` with `a`, `weibull` with `c`, `expon`, and `beta` with `a` and `b`, each with an optional `loc` (default 0) and `scale` (default 1) named as DIST.FIT spills them, so a fit feeds a simulation as it is; `pert` with `low`, `mode`, `high`, a beta scaled to that range; `empirical` with a `source` range such as `Data!C2:C500`, whose numbers, read once in reading order, are drawn equally likely), recalculates a copy of the workbook as a tornado does, and the reply gives each result cell's mean, sample standard deviation, `"percentiles"` (default `[5, 50, 95]`, numpy's linear method), the share of trials strictly `"below"` and `"above"` each threshold, and the inputs ranked by Spearman correlation with it. The draws equal numpy's legacy `RandomState(seed)` taking all of one input's draws before the next, in the order given (default seed 0 and 1000 trials, at most 10000); on a large workbook fewer trials run, bounded by trials × cells, and the reply says how many. `"correlations": [{ "cells": ["Inputs!B2", "Inputs!B3"], "rho": 0.6 }]` correlates inputs by Iman and Conover's rank method: each input keeps exactly numpy's draws, reordered across trials so each pair's Spearman correlation comes near its rho, and the reply gives the correlation drawn; pairs that cannot hold together (no positive-definite matrix has them), a cell that is not an input, or fewer trials than correlated inputs are refused. Trials where a result is not a number are counted by value and left out of its statistics. An input holding a formula or text, the result as an input, or a parameter numpy refuses is refused. The workbook is not changed.
- Every reply runs Excel's background error checking on the formulas as written ([Detect formula errors in Excel](https://support.microsoft.com/en-us/excel/detect-formula-errors-in-excel), [Fix an inconsistent formula](https://support.microsoft.com/en-us/excel/fix-an-inconsistent-formula)) and, when it finds something, names the first few cells, the rest counted:
  - a formula that differs from the pattern its neighbours in the column or row agree on, compared in R1C1 form so copied formulas match, with the formula the pattern gives there (`=A4*B2` under `=A1*B1`, `=A2*B2`, `=A3*B3` gives `=A4*B4`). Neighbours on both sides, or two on one side for the end of a run. A formula linked to them is left alone: a total reading them, a total of the inputs they read (`=SUM(A1:C3)` under row sums), or an opening balance they build on. A formula that matches the formula beside it is part of a run, not against one;
  - a hard-coded override: a formula writing a number where the pattern reads a cell (`=A2*1.1` among `=An*Bn`), or a number typed between two formulas of one pattern;
  - a formula whose range in its own column or row stops short of typed numbers between the range and the formula (`=SUM(B2:B5)` in B7 with B6 filled, the range it should have read suggested). A formula in between (a total above an average) is not data left out.
  - a cell two rules flag is named once, by the first, as Excel marks a cell with one indicator.
- `presentSpreadsheet` also takes `audit`: `true` for every sheet, or a list of sheet names. The reply then lists every finding of those sheets (a bounded number a sheet), and adds Excel's rule for formulas reading an empty cell (a single-cell reference; not in the always-on note, since a sheet being built reads inputs not yet typed). A sheet with nothing to flag is reported as such. It also adds, after those, three more of Excel's rules ([Detect formula errors in Excel](https://support.microsoft.com/en-us/office/detect-errors-in-formulas-3a8acca5-1d61-4702-80e0-99a36a2822c1); `XlErrorChecks` in [the VBA reference](https://learn.microsoft.com/en-us/office/vba/api/excel.xlerrorchecks)), and two lists to review:
  - a table column whose formulas share one form (R1C1, so `=[@Qty]*[@Price]` in every row is one) in more than half its data rows, two at least, is a calculated column, and any other non-blank cell in it is named with the formula the column gives there: a formula of another form, or a value typed over it;
  - a cell kept as text (Text format) whose text reads as a date with a two-digit year (`1/1/31`), which a formula may read in the wrong century;
  - on a protected sheet, a formula cell inside an unlocked range, which the person can type over;
  - a run of three or more formulas of one form along a column (or a row, for cells in no column run) that writes a number into every formula as an operand of `+ - * /` (`=B2*1.08` down a column), other than 0 and 1, to be moved to an input cell; a function's argument (`ROUND`'s digits) is not counted;
  - the cells calling volatile functions, recalculated at every change ([Excel Recalculation](https://learn.microsoft.com/en-us/office/client-developer/excel/excel-recalculation): `NOW`, `TODAY`, `RANDBETWEEN`, `OFFSET`, `INDIRECT`, `CELL`, `INFO`, with `RAND` and `RANDARRAY`; `SUMIF`, volatile only for some arguments, is left out).
  - A cell an earlier rule names is not named again. Excel's rules for numbers stored as text and table validation are covered elsewhere (the data profile, validation notes). "Misleading number formats" is not checked: no Microsoft page found defines it.
- `presentSpreadsheet` also takes `structure`: `true` for every sheet, or a list of sheet names, for a workbook someone else built, as Excel's Spreadsheet Inquire analyses one. Each non-blank cell of those sheets is an input (a value some formula reads; its note quoted), a calculation (a formula another formula reads; a spill's anchor counts when a cell of its table is read), an output (a formula no formula reads), an unused constant (a number, logical or error no formula reads) or a label (text no formula reads), written as ranges where they run together. A sheet whose values no formula reads, and that holds no formula, is named as likely raw data. The reply also gives, for each pair of sheets, how many formulas on one read the other, and an order of the sheets from inputs to outputs when the links allow one; the formula cells on a circular reference; and the formulas calling INDIRECT or OFFSET, whose reads are known only when calculated and are not counted. "Reads" is what `dependents` walks, so an output is a cell `dependents` finds nothing reading. Every list is capped and the rest counted; sheets past a length are counted. The workbook is not changed.
- `presentSpreadsheet` also takes `insights`: `true` for every sheet, or a list of sheet names, each a table with a header row as `profile` reads it. The reply tests the relationships in the table, as Excel's Analyze Data and Sheets' Explore suggest them but with their statistics: every pair of number columns over the rows both fill (Pearson's r and p, Spearman's beside them, largest |r| first); each number column's least-squares slope per day over the first date column, with its p and r²; and for each text column of 2 to 10 levels (fewer levels than rows), each number column's one-way ANOVA across them, with F, p and the group means. Every p of a sheet is adjusted together by Holm's method (as `PADJUST`), and a result is called significant when its adjusted p is below 0.05; a trend that is not is written as no clear trend. Columns holding one value, text columns with a different value on every row, pairs where one column's formulas read the other (directly or through other columns) and tests with fewer than 3 rows are left out and named or counted. Each list is capped and the rest counted. The statistics match scipy's pearsonr, spearmanr, linregress and f_oneway and statsmodels' multipletests (`tests/tools/generate_insights_reference.py`). The workbook is not changed.
- `presentSpreadsheet` also takes `profile`: `true` for every sheet, or a list of sheet names. The reply then profiles each sheet's data from the calculated values, as pandas' `describe()` and `info()` do:
  - the used range, whether row 1 reads as a header, and how many data rows there are. Row 1 is a header when it is all typed text and some cell below it is not text, so a table of text alone is read without one;
  - for each column: its type (number, date, text, logical, or mixed with how many of each), distinct values, formulas (a table's spilled cells count), blanks and errors;
  - the min, max and mean of its numbers, to six significant digits; the first and last of its dates; and its first distinct texts;
  - problems: a header given to two columns (ignoring case), data under a blank header, and data rows holding the same values in every column (compared as `DROPDUPLICATES` compares them, so they are the rows it would drop, except that empty rows are never named, where `DROPDUPLICATES` keeps one of them; a formula counts by its value);
  - typed total and subtotal rows inside the data, which a `SUM` or `GROUPBY` over the column would count twice: a row with no formula whose numbers (dates apart) each equal numpy's `nansum` of their column over the rows since the last total row (a subtotal), or over every data row above that is not a total (a grand total), to floating rounding, with at least two numbers summed and not every sum 0. One coincidence is not enough (an id 3 under ids 1 and 2), so the row must also carry a label (`Total`, `Subtotal`, `Grand total`, `Sum`, `合計`, `小計`, `総計`), sum two columns or more, or leave blank, or hold text in, a column left of its sums where every row summed holds a number, a date included (the key a total has no value for). A total a formula works out is the model and is not named. The rule matches `tests/tools/generate_total_rows_reference.py` (numpy);
  - data-quality problems in each column profiled, as Google Sheets' cleanup suggestions find them, each naming its first cells: typed text with stray spaces (leading, trailing, two in a row, or a non-breaking space, which `TRIM` leaves in place); texts that differ only in case or surrounding spaces (`"NY"` and `"ny "`, compared as pandas' `str.strip().str.casefold()`), asked as a question since case can matter in codes; texts that may be one value spelled several ways (`"Acme Inc."`, `"ACME, Inc"`, `"Inc Acme"`), grouped by OpenRefine's fingerprint key: lower-cased, accents stripped and letters such as `ß` and `ø` mapped to ASCII, punctuation removed, and the words sorted with repeats dropped, as its `FingerprintKeyer` does (`tests/tools/generate_fingerprint_reference.py` ports it), except that a text starting with what punctuation leaves as a space keys as without it; a group the case-and-spaces line already names is not named again; typed numbers outside `OUTLIERS`' IQR fences (none when the quartiles meet, and never a formula's number such as a total row); and numbers or dates typed as text (kept as text by a Text format) in a column that also holds numbers or dates.

  A number is a date when its format is a date format, or when it was written as date text; a formula's date without a date format counts as a number. The profile is kept short: twenty columns a sheet at most, and the whole profile stays within a few thousand characters, columns and then sheets cut where they no longer fit. Columns and sheets left out are named, and sheets left out can be asked for by name.

- QuickJS loads only for a workbook that defines functions. The View and `readCalculatedRange` load it themselves; a host calling `calculatedRange` directly passes the set from `loadCustomFunctions`.
