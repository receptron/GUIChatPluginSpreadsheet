# fix: a lookup value or a criteria given an array answers once per element (#370)

## Problem

`SUM(COUNTIF(A:A,{"a","b"}))`, `VLOOKUP(A1:A3,T,2,FALSE)`, `MATCH({"c","b"},r,0)`, `INDEX(r,{4;1})` were `#VALUE!`: these functions were not on the element-by-element lists.

## Fix

`PARTLY_ELEMENTWISE` (registry.ts), by argument position:

- VLOOKUP and HLOOKUP: the lookup value, the column or row number, the match flag.
- MATCH: the lookup value and the match type. XMATCH: the lookup value and both modes.
- XLOOKUP: the lookup value only (its if_not_found may be a table).
- INDEX: the row and column numbers.
- COUNTIF, SUMIF, AVERAGEIF: the criteria. COUNTIFS, SUMIFS, AVERAGEIFS, MAXIFS, MINIFS: every criteria (`criteriaPlaces`, every second argument).

The table and the criteria ranges are read whole, as before.

## Out of scope

An element whose answer is itself a table (`INDEX(T,0,{1,3})`, `XLOOKUP({1;2},r,T2)` with a two-column return) is `#VALUE!` per element, as it was `#VALUE!` or `#N/A` before. CHOOSE with an array index.

## Tests

`tests/engine/test_lookupValuesElementwise.ts`: each function, the column number, the classic `SUM(COUNTIF(…,{…}))`, one criteria unchanged, and a generated check that each element is the call on that element (seed printed).
