# fix: SEQUENCE reads an empty rows argument as 1 (#269)

SEQUENCE read rows with `numberArg`, so `=SEQUENCE(,3)` was #VALUE! where Excel answers one row of
three; its other three arguments already read an empty one as 1. Rows now does too.

Verification: `tests/engine/test_sequenceEmptyRows.ts`.
