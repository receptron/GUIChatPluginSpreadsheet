# feat: data tables written into the sheet (#1091, second step)

## Goal

A sheet's optional `dataTables` list draws Excel's What-If Analysis > Data Table into its cells, laid out as Excel's dialog takes it:

```json
{ "range": "C2:D5", "columnInput": "B3" }
```

- `range` is the block selected in Excel's dialog: the formula row (or column) and the values to substitute included.
- `columnInput` only: values down the first column, formulas along the first row; each result is the formula above it with the value to its left written into the input cell.
- `rowInput` only: values along the first row, formulas down the first column.
- Both: a formula at the top-left corner, row input values along the first row, column input values down the first column.
- Results fill the block without its first row and column, and recalculate whenever the sheet is calculated, as Excel's `{=TABLE()}` cells do.

## Scope

- In: the sheet field, its calculation, the reply's problems for tables not drawn, row/column insert and delete moving the table, the Excel download writing Excel's data-table formula (`<f t="dataTable">`), and the xlsx import reading it back.
- Out: named scenarios (the next step of #1091); typing `=TABLE()` into a cell (Excel does not allow it either).

## Design

- `src/engine/dataTables.ts` (pure): reads `dataTables` leniently, a sentence per entry left out; the geometry of a table (its results' cells, the cells whose values are substituted, the formula cells read).
- `src/engine/dataTableFill.ts` (pure, the calculation injected): the workbook with every drawable table's results written into its result cells. Each substitution writes the edge value into the input cell(s) of a copy of the workbook, calculates the table's sheet, and reads the formula cells. Inside those calculations no table is drawn, so a table never reads its own results.
- A table is not drawn when its result cells hold something, when it overlaps a table drawn before it, or when it would take the workbook past a named bound of substitutions.
- `calculateSheet` fills the tables first, then calculates as before; a workbook without tables takes the old path untouched. The fill is kept per sheets list, so calculating every sheet of one workbook fills once.
- A result is written as a stored value: a number or logical as itself, text and errors as a formula giving exactly that value.
- `src/core/dataTableProblems.ts`: the reply's sentences; `src/core/dataTableShift.ts`: row/column changes.
- `src/vue/xlsxDataTables.ts`: the download's `<f t="dataTable" ref r1 r2 dt2D dtr>` on each table's first result cell (r1 the row input in a two-input table, r2 the column input).
- `src/core/xlsxDataTableImport.ts`: an opened file's `<f t="dataTable">` read back as `dataTables`, its result cells left blank for the table to fill.

## Tests

- Reading: every malformed entry and the geometry of each orientation.
- Microsoft's worked examples: a loan payment over interest rates (one input, two formulas), the same laid out along a row, and over rates and terms (two inputs), each checked against the payment worked by hand.
- A generated property (seeded): each table cell equals the output recalculated after writing that input value into the workbook.
- Not drawn: result cells written, overlapping tables, the bound; the reply's sentences.
- Download and import: the formula written with Excel's attributes, and read back into the same table.
- Workbooks without tables calculate exactly as before (the old path).
