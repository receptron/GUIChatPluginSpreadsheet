# REDUCE / SCAN initial value written as a reference (#1028)

Part of #680, row 22 of the census ranking.

## Problem

`=REDUCE(A1, A2:A2, LAMBDA(a, v, ISREF(a)))` answers FALSE. Excel answers TRUE (`reduce_isref_initial_reference`).

## Rule

A LAMBDA parameter bound to a reference keeps it (`lambda_reference_params` goldens). REDUCE's and SCAN's accumulator therefore starts as the reference when the initial value is written as one. After the first step, the accumulator is the LAMBDA's answer, as before.

## Change

- `initialReference(written)` in `src/engine/functions/accumulatorStart.ts`, a pure function: the trimmed reference text, or null.
- `accumulatorText` in `let-lambda.ts` hands the LAMBDA that text on step 0. Otherwise it hands the held value.

## Decisions (recommended option, unrecorded)

- A blank cell written as the initial value is now read as the blank reference. `a&v` joins it as empty text, as `LAMBDA(r, r&v)(Z9)` does; before, it read as 0.
- SCAN follows REDUCE.

## Verification

- Census, old vs new, over the LAMBDA-family goldens.
- Generated differential: every changed answer equals the LAMBDA applied by hand.
- Generated test with `REDUCE_INITIAL_REFERENCE_SEED`.
- Mutation checks.
