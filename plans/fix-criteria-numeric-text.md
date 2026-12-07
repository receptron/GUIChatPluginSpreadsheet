# Criteria against a number and numeric text (#1042)

Part of #680.

## Problem

A criteria's ordering against a number (`">1"`) also matches text that spells a number ("23"), and its
`<>` against a number skips that text. Excel does neither (IronCalc's Excel-saved COUNTIF, COUNTIFS and
DCOUNTA workbooks).

## Rule (from the recordings)

- `<`, `<=`, `>`, `>=` against a number match number cells only.
- `<>` against a number matches every cell but the numbers equal to it, the text "23" included.
- `=` and a bare criteria still match the number and the text that spells it. Text criteria are unchanged.

## Approach

- New pure file `criteriaNumberCells.ts`: what a number cell is, the ordering matcher and the inequality
  matcher against a number.
- `criteriaMatching.ts` routes the numeric ordering and the numeric `<>` through it. `<>` against text stays
  the negation of `=`.
- Typed cells reach the matcher as numbers already, so only text from formulas (`="23"`, a text result)
  changes.

## Verification

- Pure tests of the new file in both directions.
- Recorded IronCalc cases, held as text, checked with `assertRecordedCase`.
- Census old vs new on all four targets, plus the text-holding census variant on the files with numeric text.
- Old/new differential over generated criteria and cells: only numeric text under a numeric ordering or `<>` changes.
- Permanent generated test against a reference written from the rule (seed printed). Mutation checks.
