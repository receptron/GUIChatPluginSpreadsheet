# fix: an aggregate skips text inside an array or a range, numeric text included (#259)

## Problem

`=SUM({"100",100})` is 200 and `=COUNT({"100",100})` is 2; Excel answers 100 and 1. Excel's aggregates skip every text value inside an array or a reference, and read numeric text only when it is written directly as an argument (`=SUM("100",1)` is 101).

## Where it lives

`isRangeNumber` (numericCoercion.ts) decides which values of a range or array a numeric read keeps. It keeps text that parses as a number. Every numeric range read goes through it: `getRangeValues` and the table-a-call-answers read in rangeReading.ts, `aggregateNumber` and `rangeNumbers` in statistical.ts.

A value typed into a cell is already read as a number by the cell reader (`getRawValue` parses "100" typed in a cell), so a typed number keeps counting. The text that reaches `isRangeNumber` is a formula's text answer (`="100"`, `=TEXT(…)`) or text in an array constant or a calculated array.

## Plan

1. `isRangeNumber` keeps numbers only.
2. Sweep the other readers that decide "number or not" over range or array cells (`holdsNumber` callers). Change those whose Excel function skips text the same way. State and justify the scope of what is left.
3. The A-variants (COUNTA, AVERAGEA, MAXA, …) keep their own rules; check they are unchanged.
4. Tests: the issue's cases, a formula cell answering numeric text, `SUM(TEXT(…))`, a typed numeric string cell still counting, direct arguments still read. Add a generated property: for an array of mixed values, SUM/COUNT/AVERAGE/MAX/MIN equal the same function over only its numbers.
5. Differential run over generated formulas, comparing main with the branch. Every difference must be text inside an array or a range.
