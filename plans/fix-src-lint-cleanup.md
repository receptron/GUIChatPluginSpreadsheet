# Clear scoria oxlint / jscpd findings under src/ (#915)

## Scope
The findings named in #915, and nothing else under `src/`. Other src findings (god-file, circular,
unused-export, and the oxlint findings in files #915 does not name) are left to their own PRs.

## Approach (behaviour-preserving)
- `reachOfAnswer`: bottom/right as scalar `reduce`s of `Math.max` over the spilled cells (no spread
  of the accumulator, and no `Math.max(...cells)` which would overflow the argument limit on a big spill).
- `letCalculation`: bind names with `every` + `push`; `every` stops at the first unwritable value
  exactly where the old `reduce` stopped calling `bindingOf`.
- `classifyCommas`: each comma's role (grouping / scaling / text) decided from its position and the
  last non-comma piece before it, which is what the old accumulator's `scales` tracked; the divisor
  is a scalar `reduce` multiplying by a thousand per scaling comma, the same operations in order.
- `nodesFrom`: the subtotal placed with `toSpliced` instead of spreading.
- `sortedRowOrder`: `toSorted` on the fresh row list (nothing else holds it, so the in-place sort
  was not relied on).
- `offsetReference`'s `number` hoisted to module scope.
- Shadowed names renamed (`regexRunaway` local, `reshapeMath` unused `_` parameters).
- `table-profile.ts` imports `cellGrid` from `table-args.ts` (identical code).
- REDUCE / SCAN share one argument reader.

## Proof
Old code copied verbatim into a throwaway harness beside the new, run over generated inputs,
whole results compared. Generator + property kept as a permanent test where the function is
non-trivial (`classifyCommas` via `numberLayout`, `reachOfAnswer`, `letCalculation`).
