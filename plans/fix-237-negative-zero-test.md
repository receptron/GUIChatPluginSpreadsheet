# fix: the generated LAMBDA test no longer expects -0 (#237)

`test_letLambda.ts` builds rows with `Math.round(random() * 40 - 20)`, which can answer -0, and
takes `a + b` as BYROW's expected sum: -0 + -0 is -0, the engine answers 0 (Excel has no -0), and
`assert.deepEqual` tells them apart. The seed comes from the clock, so CI failed now and then
(`LAMBDA_SEED=224225`). The generated value is now `+ 0`, which turns -0 into 0. The engine is
not changed.
