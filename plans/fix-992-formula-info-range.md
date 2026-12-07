# fix: ISFORMULA and FORMULATEXT over a range answer one value per cell (#992)

Part of #680 (census refresh row 12).

## Defect

ISFORMULA and FORMULATEXT read only the top-left cell of a one-area range. Excel lifts them over the range:
`INDEX(ISFORMULA(A1:A2),2)` is TRUE with A2 `=1+1`, and `INDEX(FORMULATEXT(A1:A2),2)` is `=2+2` (recorded
Mac en-US and Mac ja-JP). The engine answered `#REF!`, since the single value has no second row.

## Rule

A one-area range (`A1:B3`, `Data!$A$1:A2`, and one OFFSET or INDIRECT names) gives each cell's own answer,
in the range's shape. A whole column or row is read as the engine reads it everywhere (#676): over the
sheet's data, so `ISFORMULA(A:A)` spills over the data's rows. Unchanged: a single cell, a union (`#VALUE!`),
a value and an error.

## Change

- `areaCellGrid.ts` (pure): the cell addresses of one corner-to-corner area, in rows, the sheet prefix kept;
  null for anything else (a single cell, an area larger than a sheet can hold).
- workbook-info.ts: FORMULATEXT and ISFORMULA answer per cell through it, and are marked as functions that
  may answer a table (`spills`).

Decided (no recording): an area larger than a sheet can hold keeps the top-left answer, as before; a whole
column or row follows the engine's data-extent reading rather than building a million-cell answer.

## Proof

- Census old vs new over all four targets for every golden calling ISFORMULA/FORMULATEXT.
- Old-vs-new differential over generated sheets and references: every changed answer is a several-cell
  corner-to-corner area, now the per-cell array whose top-left element is the old answer.
- Permanent tests with a generated property (seed printed).
