# fix: the postfix % operator (#198)

`=A1*10%` came back as its own text: nothing rewrote `%`, so the expression failed the
`new Function` allowlist and fell through to `return expr`.

`percentOperator.ts` rewrites each `%` outside a string literal into a bracketed division of the
operand right before it — a number, reference, name, bracketed group or call (`SUM(A1)%`),
`'My Sheet'!A1` and `1E-2` included. The bracket gives `%` the highest precedence, as in Excel
(`=2^50%` is 2^0.5, `=-50%` is -0.5). A `%` with no operand before it is left as written.
`evaluateFormula` applies it beside `logicalLiteralsAsBooleans`; the rewrite leaves no `%`
outside literals, so the recursive calls see it as a no-op.

Out of scope: `="5"%` (a text operand) stays unsupported; `=10%` answers 0.1 without Excel's
automatic percent display format.

Verification: tests/engine/test_percentOperator.ts (the end-to-end cases fail on main).
