# feat: precedents — trace a result up to the input cells it rests on (#1402)

Part of #1397.

## Problem

`explain` shows what a formula reads one level deep; `dependents` walks down from an input to every
result it moves. Nothing walks up, so an agent reporting a total cannot see which inputs it finally
rests on, nor the notes that say where those inputs came from.

Reference: Excel's Trace Precedents ("Display the relationships between formulas and cells",
https://support.microsoft.com/en-us/office/display-the-relationships-between-formulas-and-cells-a59bef2b-3701-46bf-8ff1-d3518771d507).
Excel draws one level of arrows per click; clicking again follows the next level. A cell on another
sheet is shown as a worksheet icon; a range read whole is boxed as one precedent.

## Request

`precedents`: a list of cells (at most `PRECEDENTS_CELLS`). For each one the reply names the input
cells it rests on through any number of formulas, with their values, notes and sheets, and the
formula cells in between.

## Rules (in `src/core/precedentWalk.ts`, pure over a calculated `Workbook`)

- Walk up level by level from the asked cell. A formula's references are read from the formula with
  its defined names and structured references written out (`Workbook.formulaWritten`), so names and
  table references are followed as the engine reads them. Other sheets and 3-D spans are followed.
- A single cell read is an input when it holds a value or is blank; a formula cell is walked through.
- A cell a table spilled into is walked to the formula it spilled from, and so is `A1#`.
- A range read whole (`SUM(A1:A10000)`) is listed as one range input (its size and kinds of cells,
  and the notes inside it, the first few), as Excel boxes it; its formula cells and spilled cells are
  walked through. A whole column or row is cut to the cells its sheet's calculation reaches.
- A formula calling `INDIRECT` or `OFFSET` is named as reading cells chosen while calculating; its
  written references are still followed (Excel traces OFFSET's reference argument), the chosen
  cells are not.
- A cycle: every cell is walked once; when the formula cells walked read each other round, the reply
  names one loop.
- Limits: the walk stops after `PRECEDENTS_TRACED` formula cells and says so; the reply lists at
  most `PRECEDENTS_LISTED` inputs and formula cells each and counts the rest.

## Verification

- Unit tests of the issue's example and each case above, both directions (formula, value, blank,
  spilled, bad name, other sheet, names, tables, cycle, limits, malformed request).
- Generated workbooks (printed seed): a value or blank cell is covered by the precedents of X exactly
  when X is among that cell's dependents, and changing a value cell not covered leaves X unchanged.
  Spills are left out of the generator: `dependents` does not follow a table's spilled cells
  (documented in the README), so the inverse property does not hold there by design.
