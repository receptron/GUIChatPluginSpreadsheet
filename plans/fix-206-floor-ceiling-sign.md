# fix: FLOOR / CEILING with a negative number and a positive significance (#206)

`sameSign` made every sign disagreement #NUM!. Excel reports #NUM! only for a positive number
over a negative significance; a negative number over a positive significance rounds the
quotient (`CEILING(-2.5,2)` is -2 in Microsoft's own example, `FLOOR(-2.5,2)` is -4).

`isPositiveOverNegative` (math-ops.ts) replaces `sameSign`. The test that pinned
`FLOOR(-2.5,2)` as #NUM! is rewritten to Excel's answer.

Verification: tests/engine/test_mathematicalFunctions.ts (the negative-over-positive cases fail on main).
