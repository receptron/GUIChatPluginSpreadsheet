# fix: approximate match over values of mixed kinds (#210)

## Problem

MATCH (1 / -1), VLOOKUP and HLOOKUP (approximate) compared values of different kinds by their
text, stopping at the first one past the target. `=MATCH(5,{1,"a",3,7})` was 1 (Excel 3),
`=MATCH(9.99E+307,A:A)` — Excel's idiom for the last number in a column that also holds text —
answered the wrong row, and `=MATCH("0",{10,"0"},1)` was `#N/A` (Excel 2).

## Change

`lookup-math.ts`: `approximateMatchIndex(values, target, order)`, a pure function: only values of
the target's kind (number, text, logical) count, others and errors are passed over; among them, the
last on the target's side before the first one past it. `findMatchIndex` routes match types 1 and
-1 through it; `lastIndexWhile` is removed.

XLOOKUP / XMATCH next smaller / larger already took only values of the target's kind
(`isNearerOnSide`), so they are unchanged. There is no LOOKUP function.

## Verification

- A differential of the old scan against the new over generated lists: identical whenever every
  value is of the target's kind; only mixed lists change.
- `tests/engine/test_mixedLookupOrder.ts`.
