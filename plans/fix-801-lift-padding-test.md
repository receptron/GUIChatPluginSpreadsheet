# fix: the lifted-argument test gives #N/A past a shorter array to the call, as Excel does (#801)

Part of #680.

## Problem

`tests/engine/test_arrayArgumentsLifted.ts` (#790) built its expected answer as `#N/A` at any position past the end of a shorter array, without calling the function. Since #793, LINEST/LOGEST/TREND/GROWTH read an error argument as `#VALUE!`, so a padded LINEST position answers `#VALUE!` and the generated check fails for most seeds.

## Which side is right

Excel gives the call `#N/A` in that place and lets the function answer. The recorded `=COUNTIFS(C1:C2,{1;2},C1:C2,{"<>x";"<>x";"<>x"})` with C2 `=NA()` is `{1;0;1}` (formulon goldens, every Mac and Windows target): the third element counts C2's `#N/A`, so the padded criterion was `#N/A`, not an answer of `#N/A`. The engine already does this (`pieceAt` writes `#N/A` in the element's place) and answers `{1;0;1}`.

So the test model is wrong, not the engine.

## Change

- The generator's expectation calls the function with `#N/A` written in the padded place.
- No engine change.

## Verification

- `ARRAY_ARGUMENT_SEED` swept over many seeds, sequentially.
- `tests/engine/test_regressionFailure.ts` (the #793 fixture) and the full check chain.
