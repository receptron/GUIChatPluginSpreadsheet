# fix: tests/ findings from the blank-element work (#949)

- `test_blankElementPassOn.ts` and `test_blankElementText.ts` repeated the fixed sheet with its per-case loop, and
  the assertion that a reader over a producer answers as over its elements (jscpd). Both move to
  `blankElementTextCases.ts` as `itAnswersOnFixedSheet(cases)` and `assertPairsAgree(sheet, pairs)`, with the
  same bodies; `answersOn`, `answeredPairs` and `AnsweredPair` stop being exported since only the module uses them.
- `test_blankElementPassOn.ts`: the `flatMap` returning `[...a, ...b]` becomes `a.concat(b)` (oxlint
  no-map-spread); the elements are objects, so `concat` flattens nothing more than the spread did.
- Proof: per-file test counts and the TAP list of test names identical before and after under fixed seeds; reading a
  blank element as 0 everywhere fails fixed and generated tests in both files.
