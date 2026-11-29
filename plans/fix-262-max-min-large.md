# fix: MAX and MIN over a large range (#262)

MAX and MIN spread the range's values into `Math.max(...values)` / `Math.min(...values)`, which
overflows the call stack past about a hundred thousand values: `=MAX(A1:A200000)` was #ERROR!.
They now reduce over the values. No other handler spreads a range into a call (searched for
`Math.max(...` / `Math.min(...` and spread arguments; the rest spread a fixed, small count).

Verification: `tests/engine/test_largeRanges.ts`, with MAXA, MINA, MAXIFS and LARGE alongside.
