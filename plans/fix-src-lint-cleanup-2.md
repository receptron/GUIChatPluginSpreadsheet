# Clear the remaining scoria src findings (#922)

## Scope
The alerts #922 names: `consistent-function-scoping` in bondDayCount.ts and rangeReading.ts,
`no-accumulating-spread` in choiceRanges.ts, `no-array-sort` in query/queryRun.ts and readTrace.ts.

## Approach (behaviour-preserving)
- `firstJanuary` and `readStoredCells` move to module scope; neither captured anything.
- `enclosingCalls` keeps its stack in a local array (`push` on `(`, `pop` on `)`); popping an empty
  stack is a no-op exactly as `slice(0, -1)` of an empty array was.
- `toSorted` replaces `sort` where the sorted array was always a fresh one (`Array.from`, a copy,
  a `map` result), so no caller relied on sorting in place.

## Proof
Old `src/` copied beside the new and run over generated inputs (`enclosingCalls`, `daysInYear`,
`tracedLoops`, plus whole-engine workbooks for QUERY grouping/pivots, lookups over stored values,
YEARFRAC / COUPDAYS and circular references), whole results compared. `enclosingCalls` keeps a
generated test: at every position of generated text it names the calls opened and not yet closed.
