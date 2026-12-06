# Whole references report the grid's size where the shape is observed (#808)

Part of #680. Follows #757 / PR #763.

## Problem

`boundWholeReferences` rewrites `A:A` to `A1:A<data height>` so that readers stay fast on sparse
sheets. Functions that report the reference's shape then see the data's size: `ROWS(A:A)`,
`COLUMNS(1:1)`, `COUNTBLANK(A:A)`, `INDEX(A:A,n)` past the data (`#REF!` instead of a blank),
`OFFSET(A:A,1,0)` (a shifted range instead of `#REF!`).

## Approach

1. A pure rule (`src/engine/wholeReferenceRole.ts`) tells, from the text around a whole reference,
   whether it is the sole argument of ROWS / COLUMNS / COUNTBLANK ("size": always the full axis),
   the first argument of INDEX / OFFSET ("position": the full axis), or anything else ("paired": the
   formula's common size, as in #763).
2. `boundWholeReferences` writes size and position references out to the full axis. Size references
   do not take part in the common size (their answer is a number, they pair with nothing). A
   position reference goes to the full axis only when its sheet's extent is the common size, so a
   line it answers, read back to its sheet's data, still pairs with the formula's other whole
   references; otherwise it keeps the common size as before.
3. ROWS / COLUMNS read bounds only, COUNTBLANK reads sparsely: nothing grows. INDEX's whole-line pick
   (a `0` position) and OFFSET's answer, where they span a whole axis of the grid, are read back to
   the sheet's data through `context.boundWholeReferences`, so `INDEX(A:A,0)` and `OFFSET(A:A,0,1)`
   build what they built before. Excel itself reads `A1:A1048576` as `A:A`, so a written full-axis
   range is read the same way there.

## Verification

- Recorded cases: census2 harness over the `shape` / `areas` / whole-reference goldens, old vs new.
- Old-vs-new differential over generated sparse workbooks and formulas with whole references inside
  ROWS / COLUMNS / INDEX / OFFSET / COUNTBLANK / SUM / SUMPRODUCT; every change explained.
- Permanent test: generator + property (a size or position reference answers as the formula written
  out to the full axis; pairing formulas unchanged), time-bound.
- `yarn bench` before and after.

## Left out

Range chains of whole references (`COLUMNS(A:C:E:G)`), `COUNTIF(A:A,"")`, and a shape observed
through a table a function answered (`ROWS(INDEX(A:A,0,1))`).
