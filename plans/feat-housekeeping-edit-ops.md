# Edit ops for workbook housekeeping (#1653)

Part of #1675.

## Goal

Six more edit ops, so an agent tidying a workbook it loaded needs one call per step instead of many cell writes:
`replace`, `duplicateSheet`, `moveSheet`, `removeDuplicates`, `splitColumn` and `trimWhitespace`.
Each reply line states what it changed and how many cells, as the existing ops do.

## Ground truth

- Google Sheets API requests: `FindReplaceRequest`, `DuplicateSheetRequest`, `UpdateSheetPropertiesRequest.index`,
  `DeleteDuplicatesRequest`, `TextToColumnsRequest`, `TrimWhitespaceRequest`.
- Excel's Find and Replace, Move or Copy (copy), Remove Duplicates and Text to Columns where Sheets is silent.
- pandas `drop_duplicates(subset, keep="first")` for which rows `removeDuplicates` keeps (fixture made by a committed script).
- `replace`, `splitColumn` and `trimWhitespace` are checked against the same change written cell by cell with `set`,
  deep-equal on the stored sheets (#1079's method); `removeDuplicates` against pandas and an oracle of its own.

## Design

Every rule is a pure function in its own file; `workbookEdits.ts` only resolves names and records writes.

1. **replace** (`findReplace.ts`): `find`, `replacement`, and optionally `range` or `sheet` (neither: every sheet),
   `matchCase`, `matchEntireCell`, `searchByRegex`, `includeFormulas` (all false by default, as in Sheets).
   - A constant cell is matched on its stored text (a number as written); the new text is written as a `set` writes
     it, so it is read again as typed, as Excel's Find and Replace re-enters a cell.
   - A formula is matched only with `includeFormulas`, on its whole text with the `=`. A result that is no longer a
     formula, or one the engine cannot read (it calculates alone to `#ERROR!` where the old one did not), is not
     written and is named in the reply. A constant whose new text would start with `=` is not written either.
   - A regular expression is the engine's REGEXREPLACE pattern (`compiledPattern`, which refuses a runaway one),
     and the replacement reads `$1` as REGEXREPLACE does. Plain text is matched literally.
   - The reply counts occurrences and cells changed.
2. **duplicateSheet** (`sheetEdit.ts`, `withSheetDuplicated`): `sheet`, `name`. The copy goes right after the source.
   - Its formulas, conditional format and validation formulas, and its own sheet-scoped names that name the source
     sheet are rewritten to name the copy, as Excel does; unqualified references stay on the copy. Formulas on other
     sheets are not changed.
   - Workbook-level fields (`functions`, `settings`, workbook-scoped names) are not copied.
   - A sheet holding tables, pivots or slicers is refused: their names are workbook-wide, and Excel renames them and
     their structured references on the copy, which this does not yet do.
3. **moveSheet** (`withSheetMoved`, already in `sheetEdit.ts`): `sheet`, `index` (0-based, as Sheets' `index`).
   Formulas are not rewritten; a 3-D span reads tabs by position, as in Excel.
4. **removeDuplicates** (`duplicateRemoval.ts`): `range` (header left out, as with `sort`), optional `columns`
   (letters of the range; all its columns when left out). Rows compare on the calculated values of those columns as
   DROPDUPLICATES compares them (exact, case-sensitive, as pandas). The first row of each group is kept, in order;
   the kept rows shift up inside the range, as a sort moves them, and the rows left at the bottom are cleared, notes
   included. Cells outside the range neither change nor move. Refused over what stops a sort (hidden rows, merged
   blocks, array formulas, spills).
5. **splitColumn** (`textSplit.ts`): `range` (one column), optional `delimiter` (`,` when left out; any text).
   - Each text constant is split; its parts are written from the source column rightwards, each read as typed
     (Excel's General). An empty part blanks its cell.
   - Formulas, numbers, logical values and text without the delimiter are left alone. A cell whose parts include one
     starting with `=` is left whole and named.
   - The reply counts cells split and non-empty cells overwritten to the right.
6. **trimWhitespace** (`textTrim.ts`): `range`. Each text constant loses whitespace at both ends and has each inner
   run of whitespace made one space (Sheets' rule). Text that would then read as a number, date or formula is left
   as it is and counted in the reply. Formulas are left alone.

`range` for `replace`, `removeDuplicates`, `splitColumn` and `trimWhitespace` may also be whole columns or rows
(`Data!B:B`, `Data!2:9`), cut to the cells the sheet holds.

Conflicts follow the existing rules: a cell another edit of the call wrote or cleared cannot be written again.
`removeDuplicates` reads calculated values, so the workbook's own functions are loaded for it, as for `sort`.

The SYSTEM_PROMPT is frozen (#1274); the sentence it would gain is posted there.

## Verification

- Each rule in both directions: normal inputs and abnormal ones (empty, wrong type, boundary, malformed patterns).
- `replace`, `splitColumn` and `trimWhitespace` against the equivalent cell-by-cell `set` edits, deep-equal on the
  stored JSON, on generated workbooks with a printed seed; a copied sheet calculating as its source; tabs moved as a
  list reorders.
- `removeDuplicates` against a pandas fixture.
- The op through the tool call and the request reader.
