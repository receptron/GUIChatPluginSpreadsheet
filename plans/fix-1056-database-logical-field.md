# Database functions read a logical field as a column number (#1056)

Part of #680.

## Recorded behaviour

IronCalc's Excel-saved workbook `calc_tests/DATABASE/DCOUNT_DCOUNTA_DGET_DPRODUCT` gives TRUE as the field:
`DCOUNT($A$1:$Q$11,TRUE,Q2:Q19)` and `DCOUNTA(A$1:Q$11,TRUE,Q$2:Q$19)`. Their answers are the counts of
column A, the first column, and not those of column J, whose label is the logical TRUE. Excel reads the
logical field as its number.

## Change

`fieldColumn` (src/engine/functions/database-math.ts) reads a logical field as its number (TRUE 1, FALSE 0)
before choosing the column as it does for a number. FALSE then names column 0, which is `#VALUE!` as it is
for the number 0.

Unrecorded, taken as the recommended option: FALSE, and a reference to a cell holding a logical value,
read the same way (the field already reads a referenced value as the value written in place).

## Proof

- Unit tests of `fieldColumn` both ways: logical, number, text, empty, error, out of range.
- The recorded cases as a fixture.
- A generated test over all twelve database functions: a logical field answers as the matching number
  field, written or referenced (seed printed).
- Old against new over generated fields: only logical fields change answers.
- Census of all four targets before and after.
