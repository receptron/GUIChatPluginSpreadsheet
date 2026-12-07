# Range chains written as plain references: one rule for their sheets (#1046)

Part of #680. Follow-up to #1037 / #1044.

## Problem

`rangeOperands.ts` decides a chain's sheet operand by operand (`chainSheet`) only when the chain holds a call or a
bracket. A chain written wholly as references keeps older text rules: `rangeChainSheets.ts` carries a sheet named on
a later part to the bare parts (`A1:Sheet2!B2` is Sheet2!A1:B2 on any sheet) and answers `#REF!` for two sheets or
for ends of two kinds (`Sheet1!A1:Sheet2!B2`, `5:Sheet2!B2`); `rangeChainBounds.ts` compares the first part's sheet
with the formula's own and reads a span of sheets continued by `:`; `sheetRangeEnds.ts` answers `#REF!` for two
ends on two sheets; `wholeReferenceRuns.ts` switches between the two rule sets. Two rules for one question, and they
disagree (`SUM(Sheet2!A:A:B2)` on Sheet2 is `#REF!`, not Sheet2!A:B).

## Rule

Excel reads a range chain operand by operand, each reference on its own sheet: a written `Sheet2!A1` on Sheet2, a
bare end on the formula's sheet, except the second end of an area written after a sheet (`Sheet2!A1:B2`,
`Sheet2!A:A`). References on two sheets make the range `#VALUE!`, as do the recorded neighbours
(`sheet_whole_column_then_cell`, `ref3d_chain_into_sheet_ref`, `union_across_sheets`). A span of sheets
(`Sheet2:Sheet3!A1`, with one area end `Sheet2:Sheet3!A1:B2`) stands alone: joined by `:` to another reference it is
`#VALUE!` (the recorded `ref3d_*` chains); alone before a value or an error, that operand decides as it does after
any one reference (`Sheet2:Sheet3!A1:#N/A` is `#N/A`). No golden records `A1:Sheet2!B2`; Excel's range operator over two sheets
answers `#VALUE!`, so that is the answer (decision recorded on #680).

A name pairs with the operand before it before it may start a span: `A:B:Sheet2!C1` is the columns A:B joined to
`Sheet2!C1`, as Excel's lexer reads `A:B` as an area first.

## Approach

- `rangeOperands.ts`: `chainSheet` answers `two sheets` for a span of sheets joined to more than its area's end among
  the references before the deciding operand; a
  name already paired with the operand before it does not start a span. `isSheetRunInLongerChain` goes.
- `rangeOperandBrackets.ts`: `withSheetedChainsWritten` covers every chain naming a sheet, written or not; the
  calculator's `readAsExcel` applies it before bounding, in place of `withRangeChainsOnOneSheet`.
- `rangeChainSheets.ts` is deleted. `rangeChainBounds.ts` keeps the geometry only: a chain naming no sheet, or every
  part the one sheet the classifier wrote, is its bounding rectangle; anything else is left as written.
- `wholeReferenceRuns.ts` loses its switch between rule sets.
- `sheetRangeEnds.ts` only writes a sheet once where both ends name it; two sheets are left as written (the formula
  paths have already answered them; INDIRECT's text still answers `#REF!` as a reference it cannot read).
- `threeDReferences.ts` (spans as function arguments) is unchanged.

## Verification

- Census old vs new over Mac en-US, Mac ja-JP, Win ja-JP and IronCalc: no golden lost.
- Old vs new differential over generated chains (`rangeOperatorGenerator.ts` extended to written sheet-qualified
  chains and spans of sheets); every changed answer explained by the rule.
- The generator and its property stay as a permanent test with a printed seed; mutation checks on the new rule;
  `yarn bench` before and after.
