# Edit ops

With `files.artifacts`, `presentSpreadsheet` also takes `path` (the saved file a reply named) and `edits` instead of `sheets`, so an agent changes a workbook it made without sending it again. The edits are applied in order, the file is written over in place (no second file), and the reply's card shows it; a View already showing the file follows the change. A cell without a sheet name is on the first sheet.

A field ending in `?` is optional.

## Ops

### `set`

Fields: `cell`, `v?`, `f?`, `s?`.

Writes one cell; an omitted `v`, `f` or `s` keeps the cell's own, and `"s": null` removes the style (a row entry of `setRows`, `appendRows` or `addSheet` too)

### `setRows`

Fields: `cell`, `rows`.

Writes a block whose top-left is `cell`; a `null` entry leaves its cell as it is.

### `clear`

Fields: `range`.

Blanks the range's cells, value, format and style.

### `fill`

Fields: `from`, `range`.

Excel's Fill Down / Copy and Paste: each cell of `range` gets the `from` cell, or the `from` block repeated from `range`'s top-left (so `range` must hold it a whole number of times), with its value, format and style and a formula's relative references moved, `$` parts kept: `{"op": "fill", "from": "Data!D2", "range": "Data!D3:D1000"}` writes `=B3*C3` … `=B1000*C1000` from `=B2*C2`. A copied empty cell blanks its target. Cells are copied as the card's fill copies them.

### `pasteValues`

Fields: `range`.

Excel's Paste Special → Values in place (Google Sheets' `PASTE_VALUES`): each formula of `range`, and each cell a formula's answer spills into, is replaced by the value it calculates to, keeping its style and the number format it shows in (a date a formula made keeps its date format). An error is kept as its code (`=#N/A`, as an opened .xlsx keeps one), and text the cell would read back as a number, date or formula, or empty text (which ISBLANK tells from a blank), as a constant formula (`="1,200"`, `=""`), so the range calculates to exactly what it did. Values written by hand are left alone. Refused over part of a spilled answer or of a legacy array formula; a whole one becomes its values. With the values frozen, a later `deleteSheet` of the sheets they read leaves no `#REF!`.

### `move`

Fields: `range`, `to`.

Excel's Cut and Paste (Google Sheets' `CutPasteRequest`): the cells of `range`, with their formats, styles and notes, land with their top-left at `to` (one cell, or a range the block's size), replacing what was there, and `range` is left empty. Every formula, defined name, conditional format and validation formula, and pivot source reading cells of the block follows them, `$` or not, onto another sheet too; one reading cells the paste replaced becomes `#REF!`; a formula moved keeps reading the cells it read, naming their sheet when it lands on another. A reference only partly in the block keeps its address, as in Excel; a whole row or column follows when the block spans it. Refused when the block or where it lands cuts a merged block, a legacy array formula, a table, a pivot, a data table, a conditional format's or validation rule's range (Excel moves those with the cells; this does not yet), or part of a spilled answer, or when an earlier edit of the call wrote or cleared a cell it takes or replaces.

### `sort`

Fields: `range`, `by`.

Excel's Data → Sort on the rows of `range` (leave the header row out): `{"op": "sort", "range": "Data!A2:F500", "by": [{"column": "C", "descending": true}]}` orders them by each column of `by` in turn (at most 64, each a column of `range`), ties kept in order, values compared as SORTBY compares them (numbers, text without regard to case, logical values, errors), a blank cell last either way. Each row's cells in `range` move whole, with their format, style and notes; a formula in a moved row has its relative references moved with it, as Excel writes it after a sort, so `=B2*C2` landing in row 5 reads `=B5*C5`, while `$` parts and references from outside the range keep their addresses. Rows past the sheet's data are left alone. Refused over a hidden or filtered row (Excel leaves those in place), a merged block, an array formula or a spilled answer.

A level of `by` may sort by one of these instead of plain values:

- **`order`**: a custom order, as Excel's custom lists sort, e.g. `{"column": "C", "order": ["High", "Medium", "Low"]}`. Cells matching an entry come first, in the list's order. The rest follow in value order, as a plain level orders them, and a blank cell comes last, even when the list names empty text (which a formula answering `""` matches). An entry is a text, a number or `true` / `false`, matched as SORTBY compares: text without regard to case, and a number never matches its text (`1` is not `"1"`). With `descending: true`, the list runs backwards, the rest follow it in descending order, and a blank cell is still last. A repeated entry keeps its first place.
- **`fill`** or **`color`**: a colour, written as a cell style writes one (`"#ffff00"`, `"#ff0"` or `"yellow"`), as Excel's Sort by Cell Colour / Font Colour and Google Sheets' `SortSpec` colour sorts do. Cells whose own style has that fill (or text colour) come first, and the rest keep their order. With `descending: true` they go to the bottom instead (Excel's "On Bottom"). A blank cell is placed by its style like any other cell. A cell whose style names no colour matches none, not even `"black"` or `"white"`.

Only the cell's own style is compared. **A conditional format's colour is not read**, unlike Excel, which also sorts by the colour a conditional format draws. To sort by what a rule highlights, sort by the values the rule tests. A level giving two of `order`, `fill` and `color`, an empty or malformed `order`, or a colour a style could not read, is refused. The reply names the form: `sorted Data!A2:F9 by C in a custom order, then B with fill #ffff00 on top`.

### `appendRows`

Fields: `sheet`, `rows`.

Writes rows from column A, below the last row holding a value. Rows landing right below an Excel table that starts in column A and has no totals row join the table, as pasting below a table does in Excel; the rows a table gains this way or by `insertRows` get each calculated column's formula (one formula in most of the column's rows, `[@Price]` and `A2` read alike), with that cell's number format and style where the new cell has none, where the edit writes nothing.

### `addSheet`

Fields: `name`, `rows?`.

Adds a sheet at the end.

### `renameSheet`

Fields: `sheet`, `name`.

Renames a sheet and rewrites every formula naming it, the cells' and the conditional formats' (`Old!A1`, `'Old'!A1`, `Old:Mar!A1`), as the tab bar and Excel do.

### `deleteSheet`

Fields: `sheet`.

Deletes a sheet; references to it become `#REF!` and its functions move to the sheet before it, as the tab bar and Excel do.

### `insertRows`, `deleteRows`

Fields: `range`.

Inserts or deletes rows written as Excel selects them (`Data!5:7`, `Data!4`): inserting at `5:7` puts three new rows there. Every formula on every sheet follows, ranges grow or shrink (`=SUM(B2:B10)` becomes `=SUM(B2:B11)`), a reference to a deleted cell becomes `#REF!`, and merged cells, legacy array formulas, conditional formats, pivots, data tables and Excel tables move with the cells, as Excel does.

### `insertColumns`, `deleteColumns`

Fields: `range`.

The same for columns (`Data!B:C`, `D`)

### `groupRows`, `groupColumns`

Fields: `range`.

Excel's Group: each row (`Model!5:20`) or column (`Model!B:D`) one outline level deeper, as entries appended to the sheet's `rows` or `columns`; refused past level 7.

### `setSheet`

Fields: `sheet`, sheet fields.

Changes a saved sheet's objects, as a Google Sheets `batchUpdate` does: `conditionalFormats`, `filterViews`, `activeFilterView`, `slicers`, `notes`, `validations`, `columns`, `rows` (row heights and hidden rows here), `freeze`, `protection`, `merges`, `names`, `tables` or `pivots`, each written as a sheet of a new workbook writes it. A field given replaces the saved one whole, `null` removes it, and one left out is kept, so the file equals the workbook created whole with them: `{"op": "setSheet", "sheet": "Data", "names": [{"name": "Amt", "refersTo": "=Data!$B$2:$B$100"}], "notes": null}`.

### `replace`

Fields: `find`, `replacement`, `range?` or `sheet?`, `matchCase?`, `matchEntireCell?`, `searchByRegex?`, `includeFormulas?`.

Find and Replace, as Google Sheets' `FindReplaceRequest`: in `range`, on `sheet`, or on every sheet when neither is given; plain text matched literally (any case unless `matchCase`, anywhere in the cell unless `matchEntireCell`) or, with `searchByRegex`, a pattern read as REGEXREPLACE reads one (one that could run without end is refused) with `$1` in the replacement. A constant is matched on its text (a number as the formula bar shows it) and its new text is entered as typed, as Excel re-enters a replaced cell; one whose new text would start with `=` is left as it was. A formula is searched only with `includeFormulas`, on its whole text; one the replace would make no formula, or one the engine cannot read, is left as it was. The reply counts the occurrences and cells changed and names the cells left.

### `duplicateSheet`

Fields: `sheet`, `name`.

A copy of the sheet named `name`, right after it, as Excel's Move or Copy makes one: its formulas, conditional format and validation formulas and its own sheet-scoped names that name the sheet name the copy; references without a sheet stay on the copy, and other sheets are unchanged. Workbook functions, settings and workbook names are not copied. Refused for a sheet holding tables, pivots or slicers, whose names belong to the whole workbook.

### `moveSheet`

Fields: `sheet`, `index`.

Moves the sheet to tab position `index`, counting from 0 (Google Sheets' `index`); formulas are unchanged, and a 3-D reference reads the tabs between its ends where they now are.

### `removeDuplicates`

Fields: `range`, `columns?`.

Remove Duplicates, as Google Sheets' `DeleteDuplicatesRequest` and pandas' `drop_duplicates(keep="first")`: of the rows of `range` (leave the header row out) holding the same calculated values in `columns` (letters; all of the range's when left out), compared as DROPDUPLICATES compares them (case and type told apart), the first is kept. The kept rows shift up inside the range, as a sort moves rows (formats, styles and notes along, relative references with their row), and the rows left below them are cleared; cells outside the range neither change nor move. Refused as a sort is.

### `splitColumn`

Fields: `range`, `delimiter?`.

Text to Columns on one column (`,` when `delimiter` is left out): each text cell is split at every occurrence and its parts written from it rightwards, over what is there, each entered as typed so a number or a date is read as one; an empty part blanks its cell. Formulas, numbers and text without the delimiter are left alone, and so is a cell one of whose parts would start with `=`. The reply counts the cells split and the cells overwritten.

### `trimWhitespace`

Fields: `range`.

As Google Sheets' `TrimWhitespaceRequest`: each text cell loses the whitespace at its ends and has each inner run of it made one space; one that would then read as a number, date or formula is left as it was, and formulas are left alone.

## Applying a call

For `replace`, `removeDuplicates`, `splitColumn` and `trimWhitespace`, `range` may also be whole columns or rows (`Data!B:B`, `Data!2:9`), read as far as the sheet holds data.

A call is applied whole or not at all. It is refused, with its problems listed (a bounded number, each cut to a bounded length, the rest counted) and nothing written, when the list holds more than 10,000 edits (a block of cells is one `setRows`), when an edit names a sheet that is not there (at that point of the order), a cell past Excel's grid, a sheet name taken or one Excel does not allow (the tab bar's rules), or deletes the last sheet; when an insert would push written cells past the grid's last row or column, or an insert or delete would cut a legacy array formula (as Excel refuses both); when an edit, a sort level of `by` or a cell of `rows` has a field it does not read (a misspelled or invented field is refused, never ignored, and a sheet's field given to a cell op points at `setSheet`); when two edits conflict (both set one field of a sheet with `setSheet`, both write one cell, one writes a cell another clears, one writes or clears a cell a later `move` takes or replaces, or a cell an earlier `move` filled or emptied, one writes a cell another deletes the row or column of, or one writes, clears, renames, sets the objects of, or inserts or deletes rows or columns of a sheet another deletes; a later edit names cells where an earlier insert or delete left them, and a cell written earlier moves with it; a formula an earlier edit wrote is still rewritten by a later rename, as typing it and then renaming would; a sheet keeps its identity through a rename); and when the edited workbook fails the checks a create applies. As a create does, a value written into a merged block's covered cell is dropped, and the reply says so. A value written into part of a legacy array formula (Ctrl+Shift+Enter) is refused, as Excel refuses it, and so is a clear of part of one; a formula written at its top-left cell re-enters it over the same range, and a clear of the whole range removes it. Edits run under the same per-file lock as `saveSpreadsheet`. With `baseVersion` (create and edit replies name the file's version), an edit on a file that changed since is refused and the reply gives the current version; without it, the edits apply to the file as it is, and a user's edit to other cells is kept.

The reply says what changed (a bounded list, the rest counted), gives the recalculated value of each cell written, and gives each formula cell that reads the cells written or cleared (directly or through others, bounded as `dependents` is) with its value before the edit and after it: the difference and, for a number that was not 0, the relative change; a spilled table's size when it grew or shrank. The results that became an error or stopped being one come first, then the largest relative changes, then other changes; the ones that stayed the same are counted and marked. The workbook before the edit is calculated for this, and each result is found there where it stood before rows, columns or sheets moved. The reply also carries the notes a create does. `explain`, `values`, `dependents`, `goalSeek` and `profile` work on the edited workbook.
