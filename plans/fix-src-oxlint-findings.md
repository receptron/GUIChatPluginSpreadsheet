# oxlint findings under src/ (full list)

Issue: #936

scoria uploads a capped subset of oxlint findings. This clears every finding oxlint reports for
`src/` with scoria's flags (`oxlint -D correctness -W suspicious -W perf`), without changing behaviour.

## Fixes by rule

- `no-shadow`: rename the inner name (or the destructured key) only.
- `consistent-function-scoping`: hoist the closure one scope out, unchanged.
- `no-array-sort` / `no-array-reverse`: `toSorted` / `toReversed` on arrays that are fresh at that
  point; where the sort mutated arrays held in a map (errorOrigins' columns), the sorted copy is set back.
- `no-accumulating-spread`: rewrite the reduce without spreading its accumulator — running totals
  through a small pure `runningTotals` helper (byteText, dataProfileNote), split-at-colon by index
  (rangeChainSheets), max over filtered extents (wholeReferences), filter + find (statistical),
  push into a local array (letCalculation, financial), map with the previous value (time-series-math).
- `no-map-spread`: build the object from its named fields (arrayExpression, etsDetect).

## Verification

- Old code (origin/main, verbatim) beside new over generated inputs, whole results compared:
  pure functions directly, internal ones as verbatim copies, and whole workbooks through
  `calculateWorkbook` plus `executeSpreadsheet` replies (profile, dependents, error origins).
- Deliberate bugs in each rewrite are caught by the differential.
- Generator + property kept as permanent tests: `runningTotals`, `partsOf`, `exponentialAverage`,
  and a not-a-number count for `leftBytes` / `rightBytes`.
- Full check chain, and oxlint reports nothing under `src/`.
