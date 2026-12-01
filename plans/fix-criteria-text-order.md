# fix: a criteria ordering against text (#366)

## Problem

`COUNTIF(A1:A6,">a")` matched nothing: `parseCriteria` read the value after `>`, `>=`, `<`, `<=` as a number only, and text became NaN.

## Fix

- `parseCriteria` (registry.ts): when the value is not a number, the ordering matches text cells by `compareText` (the collation `<` and SORT use), case-insensitively. Numbers, logical values and blanks are not matched.
- A value beginning with another operator (`">="`) or naming a logical value (`"<TRUE"`) keeps matching nothing: Excel's reading of those is not settled.
- Orderings against a number are unchanged.

## Tests

`tests/engine/test_criteriaTextOrder.ts`: the reported counts, SUMIF / AVERAGEIF / COUNTIFS, the values never matched, and a generated check against comparing the values directly (seed printed).
