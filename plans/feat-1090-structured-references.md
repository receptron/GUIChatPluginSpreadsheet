# Excel tables and structured references (#1090)

Part 1: the engine resolves structured references, the tool writes and lists tables. Part 2 (a follow-up issue): the xlsx
export writes the tables and keeps the structured-reference formulas.

## Storage

A sheet's `tables` list, next to its `names`: `{ name, range, totalsRow? }`. `range` is an A1 range on that sheet, its first row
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
- A table name follows the defined-name spelling rules; a name used twice, a range that is not one, a table too short for its
  header, a data row and its totals row, and two tables sharing a cell are refused and reported, the first one kept.
  A table name that is also a defined name is reported, and the table wins.
- Workbooks without tables are untouched: the rewrite does nothing when no sheet defines one, and brackets outside any table's
  reach are left as written.

## How

A text pass, like the defined-name pass: before Excel's reading of a formula, each structured reference is written as the A1
reference it stands for, the sheet written when the table is on another. It runs before the defined names are written in and
again after, so a name whose definition is a structured reference resolves at the cell using it, as `@` in a name does in Excel.

## Where

- `src/engine/structuredReferenceSyntax.ts` — pure: the bracketed part read into items and columns.
- `src/engine/tables.ts` — pure: the spec shape, the table rules, the column names, the problems.
- `src/engine/structuredReferences.ts` — pure: a formula's text with its structured references written as A1 references.
- `calculator.ts`: the hook. `src/core`: the schema and system prompt, the reply's list of tables and problems, `explain` /
  `dependents` reading through tables.

## Verification

- IronCalc's parser tests write the A1 reference each structured reference of theirs resolves to: the same answers here.
- formulon's and IronCalc's goldens hold no structured reference (checked); the census over every golden is unchanged.
- Generated tables: each structured reference answers what its A1 reference answers.
- Old vs new over generated workbooks without tables: identical answers.

## Left out

- Writing the tables into the xlsx export (part 2).
- A table growing by itself when a row is typed under it: the agent widens `range`.
