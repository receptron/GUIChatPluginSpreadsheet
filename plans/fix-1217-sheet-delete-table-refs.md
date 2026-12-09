# A deleted sheet's tables: structured references to them become `#REF!` (#1217)

Part of #680.

## Defect (reproduced on main)

A workbook with `Report` (`=SUM(Sales[Amount])`, `=ROWS(Sales)`, a name `Total` defined as `=SUM(Sales[Amount])`)
and `Data` holding the table `Sales`. Deleting `Data` with `withSheetDeleted` leaves every formula and the
name's definition as written, and they show `#NAME?`. If a table named `Sales` is added later, they silently
read it.

## Excel

Deleting a sheet that holds a table turns each reference to that table into `#REF!`: `=SUM(Sales[Amount])`
becomes `=SUM(#REF!)`, `=ROWS(Sales)` becomes `=ROWS(#REF!)`, and a name's definition the same way. Each then
answers `#REF!`.

## Rule

A pure function (`src/core/tablesGone.ts`): the usable tables of the workbook (as `tableSetOf` reads them) that
stand on the deleted sheet, and a formula with every reference naming one of them (`Sales[...]` with any
specifier, or the bare `Sales`) written as `#REF!`. Text in quotes, a LET/LAMBDA binding of the same name, a
function call and a reference with no table name (`[@Amount]`, which reads the table holding the formula's own
cell) are kept. A table on the deleted sheet that the workbook cannot use (a bad range, a second spelling of a
name another sheet's table already took) is not the table its name reads, so its name is left alone.

The scan is the one `structuredReferences.ts` already uses to resolve references, given a different writer, so
what counts as a reference to a table cannot drift between resolving and deleting. That refactor is checked
old-vs-new over generated formulas.

`withSheetDeleted` applies it with the sheet-prefix rewrite to every cell formula, name definition,
conditional-format rule formula and validation formula.

## Out of scope

Moving a table's range on row/column edits (#1176). A rename is unaffected: a structured reference names the
table, not its sheet.
