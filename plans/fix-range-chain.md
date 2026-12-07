# Range chains over references take the bounding rectangle (#830)

Part of #680.

## What Excel answers

Excel's `:` is left-associative and joins two references into the smallest rectangle holding both
(formulon `shape`, `range_endpoint_calls`, `cross_sheet_refs` goldens, Mac / Win 365):

- `A1:C3:E5` is `A1:E5`; `A:C:E:G` is `A:G`; `1:3:5:7` is `1:7`; `H:H:E:E` is `E:H`.
- A whole column or row spans its whole axis, so `A:C:E1` is `A:E`, `1:3:E5` is `1:5`, and `A:C:1:3`
  is the whole grid.
- `A1:OFFSET(A1,2,1,2,1)` is the rectangle of `A1` and `B3:B4`, `A1:B4`.
- `Sheet2!A:A:B2` written on Sheet1 is `#VALUE!`: the sheet prefix belongs to the area `Sheet2!A:A`,
  so `B2` is on the formula's own sheet, and a rectangle cannot span two sheets. On the formula's own
  sheet the same chain shape is valid (`A:C:E1`), so the error is the sheets, not the whole column.
- A 3-D reference continued by `:` (`Sheet2:Sheet3!A1:B2:C3`) is `#VALUE!`.

## Approach

- `src/engine/rangeChainBounds.ts` (pure): each written reference run of three or more parts becomes
  its bounding rectangle, a whole reference when any part is a whole column or row (so #763 / #817's
  bounding to data and grid-size reading apply unchanged). Parts are grouped as Excel's areas (two
  ends of one kind, or a lone cell). A chain naming a sheet after its first part keeps the existing
  rule (`rangeChainSheets.ts`: the sheet carries to the bare parts, `#REF!` for two sheets). A sheet
  named on the first part only is `#VALUE!` unless it is the formula's own sheet. A 3-D chain is
  `#VALUE!`.
- Called from `readAsExcel` before `withRangeChainsOnOneSheet` (written chains, before whole
  references are bounded), and in `evaluateFormula` after reference calls are resolved (a chain an
  OFFSET / INDEX result completes).
- Left as written: a chain with a part that is no reference, an error part, a part past the grid,
  a first area of two kinds (`A1:B:C`), and a chain with column parts in a formula that binds names
  (LET / LAMBDA), where a short name could read as a column.

## Verification

- Unit tests of the rule in both directions; recorded Excel cases as a fixture.
- Census old vs new over the goldens holding a chain; a cross-sheet probe for `cross_sheet_refs`.
- Old vs new differential over generated chains of two to four parts of every kind inside SUM /
  ROWS / COLUMNS / COUNTA / INDEX / SUMPRODUCT, against the bounding-box rewrite as oracle; a formula
  without a chain must answer the same. The generator and property stay as a test.
