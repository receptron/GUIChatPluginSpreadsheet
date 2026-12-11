# Clear the scoria alerts in tests (#1609)

scoria's code-scanning alerts under `tests/`: oxlint warnings, two unused exports, and duplicated blocks.
Test code only; no test is added, removed or weakened.

## oxlint

scoria uploads at most forty oxlint findings, sampled from every finding in `src` and `tests`. The alert
count only drops once the total is under that cap, so this PR clears the test findings and #1608's last
PR clears the ones in `src`.

- `consistent-function-scoping`: each helper that reads nothing from its scope moves, verbatim, to the
  outermost scope that still sees every name it reads: module scope for all but two, which stop at the
  enclosing callback whose names they read. The move was made by resolving every identifier with the TypeScript checker, not by
  oxlint's word: oxlint only says a helper reads nothing from its *parent*, and two helpers read a
  grandparent's names. A helper whose name is taken where it would go is renamed first, its references
  renamed by the checker's resolution; two identical copies of the hidden-rows reader in
  `test_xlsxAutoFilter.ts` become one.
- `no-shadow`: the inner name is renamed (`__` for an unused parameter beside an outer `_`).
- `no-array-sort`: `.sort()` on an array the test just built becomes `.toSorted()`.
- `no-map-spread` / `no-accumulating-spread`: an array copy becomes `Array.from`, an appended element
  `concat`, an object copy `Object.assign({}, …)` with the same sources in the same order (so a generator's
  random draws keep their order), and a reduce merging into its own fresh accumulator `Object.assign`.
- `prefer-set-has`: the fixture formula list in `test_expandingReference.ts` becomes a `Set`.

Left: the two `no-await-in-loop` in `pivotEditorProtection.test.ts`. Each case opens its own editor and
asserts on what that one saved after its `await`; running the cases at once would interleave them over the
shared fake host, which is what the sequential loop avoids.

## knip

`PATH` and `fakeHost` in `tests/vue/fakeSheetHost.ts` are used only in that file, so they lose `export`.

## jscpd

scoria uploads at most twenty duplicate pairs and jscpd finds far more across `tests`, so no edit here
lowers the alert count. The hidden-rows reader above is the one copy removed; the rest are left.

## Verification

- Per-file test counts (tests, pass, fail) for every changed test file, and for the files that import a
  changed helper, are identical before and after: `counts.sh` over both trees, diffed.
- Mutation spot-checks: for a sample of changed tests, break the covered code and confirm the test still
  fails.
- `yarn typecheck`, `yarn test`, `yarn test:engine`, `yarn test:fixtures`, and oxlint / knip / jscpd over
  `src` and `tests` with no new finding.
