# A sheet-qualified operand beside a call or in brackets keeps its sheet (#1038)

Part of #680. Follow-up to #1030 / #1037.

## Problem

`rangeOperands.ts` reads a sheet-qualified operand as a reference, but the sheet is lost once a call beside `:` is
written in or brackets are kept: `SUM(OFFSET(A1,0,0):Sheet1!B2)` is `#ERROR!`, `=A1:(Sheet1!B2)` the text `1:(5)`,
`SUM((Sheet2!A1):C3)` `#VALUE!` even on Sheet2. The other way round, `SUM(OFFSET(Sheet2!A1,0,0):B2)` on Sheet1 sums
Sheet2!A1:B2, carrying the call's sheet to `B2`.

## Rule

Excel reads a range chain operand by operand: each reference is on its own sheet. A bracketed reference is on the
sheet of what it holds, a call's answer on the sheet it names, a written `Sheet2!A1` on Sheet2, a bare end on the
formula's own sheet, except the second end of an area written after a sheet (`Sheet2!A1:B2`, `Sheet2!A:A`), which is
on that sheet (the #830 goldens: `Sheet2!A:A:B2` on Sheet1 is `#VALUE!`). The first operand that is no reference
still decides; before it, references on two sheets make the range `#VALUE!`. No golden records a two-sheet range
beside a call or in brackets; the 3-D goldens (`Sheet2:Sheet3!A1:B2:Sheet2!C3`) and `union_across_sheets` answer
`#VALUE!`, so that is the answer here (recorded on #680).

A chain whose every operand is written as a reference run writes it (ends, `Sheet!` ends, lone number / logical /
error tokens) keeps the existing written-chain rules (`rangeChainSheets.ts`, `rangeChainBounds.ts`); this change
leaves those answers alone.

## Approach

- `rangeOperands.ts` (the one classifier): each operand says the sheet written on it; `chainSheet(tokens, chain, own)`
  answers the one sheet a chain's references are on with their ends, `two sheets`, or nothing to decide yet (an
  operand that is a call, a name, a value, a span of sheets, or a bare end with the formula's sheet unknown).
  `isSheetRunInLongerChain` says when a written run naming a sheet is only part of its chain.
- `rangeOperandBrackets.ts`: `withSheetedChainsWritten` writes a chain that names a sheet and holds an operand that
  is not written (brackets, a call, text, a sign) with every end on its sheet (`Sheet2!A1:Sheet2!B2`), or `#VALUE!`
  for two sheets; `evaluateKeepingBlanks` applies it, which every formula text passes through (a cell's, a
  LAMBDA's with its argument written in). A bracketed call beside a sheet now loses its brackets like any other
  bracketed call: its answer is written in on its sheet.
- `joinedAtRangeOperator` (calls beside `:` written in by the evaluator, choosing calls, INDEX) and OFFSET / INDIRECT
  resolution: when the chain names a sheet, the call's answer is written bracketed on its sheet (`joinedOnSheets`)
  and the chain read by the same rule.
- The written-run passes (`rangeChainSheets.ts`, `rangeChainBounds.ts`, through `wholeReferenceRuns.ts`) and
  `sheetRangeEnds.ts` leave a run naming a sheet that is only part of a longer chain. The span reader
  (`threeDReferences.ts`) no longer reads the `A` of `#N/A:Sheet2!A2` as a sheet; that text was always rewritten
  before it before, and now reaches it.

## Verification

- Census old vs new over every target (Mac en-US / ja-JP, Win ja-JP, IronCalc): no golden lost.
- Old vs new differential over generated chains (`rangeOperatorGenerator.ts` extended with sheet-qualified
  operands, bracketed, called and written, on the own sheet and another); each changed answer explained.
- The generator and its property stay as a test with a printed seed; mutation checks on the new rule.
