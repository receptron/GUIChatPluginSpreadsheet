# fix: hoist isPart in test_rangeChainSheets (#944)

`oxlint -D correctness -W suspicious -W perf tests` reports `unicorn(consistent-function-scoping)` on the
`isPart` closure inside the generated-runs test of `tests/engine/test_rangeChainSheets.ts`; it captures nothing.

- Move `isPart` to module scope beside the other generator constants. Body unchanged.
- Proof: per-file test and pass counts identical before and after under a fixed `CHAIN_PARTS_SEED`;
  breaking `partsOf` (accepting runs with a malformed part) still fails the test.
