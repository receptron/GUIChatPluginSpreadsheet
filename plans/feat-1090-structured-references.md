# Excel tables and structured references (#1090)

Part 1: the engine resolves structured references, the tool writes and lists tables, and the xlsx / CSV export writes each
structured reference as the A1 reference it stands for, so the file answers what the card shows. Part 2 (#1168):
the xlsx export writes the tables themselves and keeps the structured-reference formulas.

## Storage

A sheet's `tables` list, next to its `functions`: `{ name, range, totalsRow? }`. `range` is an A1 range on that sheet, its first row
the header row; with `totalsRow: true` its last row is the totals row. The column names are the header row's cells, as in Excel:
an empty header is `Column<n>` by its place, a repeated one is numbered (`Amount`, `Amount2`). The workbook file is the sheets
array, so tables are saved and loaded with it unchanged. A table does not grow by itself: rows are added by widening `range`,
and every formula referring to the table follows.

## Rules (Excel's, from Microsoft's "Using structured references with Excel tables")

- `Table[Column]`, `Table[[Column]]` and `Table` alone (or `Table[]`) are the data rows; `[[A]:[C]]` is a span of columns, in
  either order.
- `#All` is the whole table, `#Data` the data rows, `#Headers` the header row, `#Totals` the totals row; `[#Headers],[#Data]` and
  `[#Data],[#Totals]` are the only pairs. Items come before the column: `Table[[#Totals],[Amount]]`.
- `@` is `#This Row`: `Table[@Amount]`, `Table[@[Jan]:[Dec]]`, `Table[@]`. Written without a table name (`[@Amount]`,
  `[Amount]`) it is the table holding the formula's cell.
- `'` escapes the character after it in a column name (`[Q'#1]`). Table and column names ignore case.
- A column, or a totals row, the table does not have is `#REF!`; so is a bracket a table's name is followed by that does not
  read as a structured reference. `@` on a row off the table's data rows (its header, its totals, another sheet) is `#VALUE!`.
- A table name follows the defined-name spelling rules and is not R or C; a name used twice, a range that is not one, a table too short for its
  header, a data row and its totals row, and two tables sharing a cell are refused and reported, the first one kept. A
  structured reference to a refused table is left as written, so it shows `#NAME?` as an undefined name does.
- A column name is matched whole, its spaces kept: `[the two ]` is not `[the two]`.
- A bracket group a sheet name follows (`[Book.xlsx]S!A1`) names a workbook and is left as written.
- A table named like a column (`AB`) is that column where `$` or `:` joins it to a reference (`AB$1`, `A:AB`).
- Inside a LET or LAMBDA call, a name it binds is that name, not a table of the same spelling: `=LET(T,99,T+1)` is 100, while `=SUM(T[A])+LET(T,99,T+1)` still reads the table outside the call (`src/engine/bindingScopes.ts`).
- A header cell, and a formula, are read whether written as `{ v }` or as a bare value.
- Inserting or deleting rows or columns (#1176, through `withAxisChange`, so the edit ops and the View's heading menu both
  reach it) moves a table's range as a range in a formula moves: it moves with rows or columns inserted above or at its
  header, grows with ones inserted among its rows (at the totals row too: the new rows are data), shrinks with deleted ones,
  and is removed when its header row or all of it is deleted. A deleted totals row leaves the table without one
  (`src/core/tableShift.ts`).
- With defined names (#1080): a formula's own structured references are written before its names, so a name spelled like a
  table or a column cannot reach into `Sales[Amount]`, and those a name's definition brings in (`Total` defined as
  `=SUM(Sales[Amount])`) are written after them (`src/engine/namesAndTablesWritten.ts`, used by the calculation and by
  `explain` / `dependents`). A defined name spelled like a table is read as the table, where Excel refuses the pair.
- Workbooks without tables are untouched: the rewrite does nothing when no sheet defines one, and brackets outside any table's
  reach are left as written.

## How

A text pass before Excel's reading of a formula: each structured reference is written as the A1 reference it stands for, the
sheet written when the table is on another. The header cells are read as stored, before dates are read in the sheet's cells.

## Where

- `src/engine/structuredReferenceSyntax.ts` — pure: the bracketed part read into items and columns.
- `src/engine/tables.ts` — pure: the spec shape, the table rules, the column names, the problems.
- `src/engine/structuredReferences.ts` — pure: a formula's text with its structured references written as A1 references.
- `calculator.ts`: the hook. `src/core`: the schema (the system prompt is left to #1274), the reply's list of tables and problems, `explain` /
  `dependents` reading through tables, and one `toEngineSheet` carrying the tables to every calculation.
- `src/vue/excelDownload.ts`: the export's formulas with their structured references written out.
- `src/core/tableShift.ts` — pure: a sheet's tables after rows or columns change; hooked into `withAsidesShifted` (`src/core/axisEdit.ts`).

## Verification

- IronCalc's parser tests write the A1 reference each structured reference of theirs resolves to: the same answers here.
- IronCalc's `tables.xlsx` (the workbook its `calc_test_no_export` tests read): every formula calculated with the file's tables
  beside the value Excel cached. Each difference is explained by rows the file hides or filters (SUBTOTAL skips them; the
  fixture carries no hidden-row layout), a table without a header row, or a text number the JSON store reads as a number. Three sheets
  free of those are kept as a fixture test.
- formulon's and IronCalc's goldens hold no structured reference (their table formulas were dropped when they were derived);
  a workbook without tables is untouched by construction, and the existing suites stay green.
- Generated tables: each structured reference answers what its A1 reference answers.
- Old vs new over generated workbooks without tables: identical answers.

## Left out

- Writing the tables into the xlsx export (part 2, #1168).
- A table growing by itself when a row is typed under it: the agent widens `range`.
- A table without a header row (Excel's `headerRowCount="0"`): every table here has one.
- Defined names (#1153, not merged when this was written) referring to a table: once both are in, the structured-reference
  pass also runs on a formula after its names are written in.
