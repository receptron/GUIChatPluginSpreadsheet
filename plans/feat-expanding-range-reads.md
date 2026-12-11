# Running totals and counts over expanding ranges (#1526)

Part of #1522.

## Problem

A formula per row over a range that grows by one row per row (`=SUM(B$1:B2)` filled down, `=COUNTIF(A$1:A2,A2)`,
`=MATCH(A2,A$1:A2,0)`) does n²/2 cell reads; Excel's own guidance names the idiom. The work cannot drop below that
without a change of algorithm, which the issue rules out. What it asks is that each read cost what a whole-column
read costs.

## Root cause (measured with a CPU profile of an esbuild bundle of the engine)

A whole-column read (`SUM(B:B)` on every row) is read once and kept (keptRangeReads.ts); every later row gets a copy.
An expanding range is a different range on every row, so it is never reused, and its per-cell cost is the cost of the
read path itself. That path spent most of its time on:

1. `cellArea.ts` listing the places to read with `Array.from({ length })` once per row, twice per read (the read, and
   the scan for formula cells the keeper makes).
2. `isCalculatedFormula` in calculator.ts building a `row,col` string key for every cell read before checking that the
   cell holds a formula at all.
3. The keeper keeping a copy of every read, so a sheet of running totals held the square of its rows in memory until
   the calculation ended, for reads never made again.
4. MATCH, XLOOKUP and the COUNTIF family over a range of stored values building an index of every range they are
   asked once (folding each text), which costs more than the one scan it replaces.

## Change

1. `cellArea.ts`: list places with plain loops (same places, same order).
2. `isCalculatedFormula`: test the written cell first, then the key (both are side-effect free; same answer).
3. `keptRangeReads.ts`: keep a read only when the same read is asked a second time. A read asked once is read as before.
4. `secondUseIndex.ts` (new, pure): the exact-match index and the equality-criteria index of a stored range are built at
   its second ask; the first ask gets an index answering "scan", which both index contracts already allow (the caller
   scans). The order index (`">"&B2`) is left as it is: its exact-sum path differs from the scan path in how it adds.

## Proof

- Old-vs-new differential: the engine bundled from origin/main and from this branch, whole `calculateWorkbook` results
  compared over generated workbooks (tests/engine/runningRangeGenerator.ts and keptReadGenerator.ts). The harness was
  checked to catch mutations of the index and of the place listing.
- Permanent: each formula of the generated reader sheet answers as it does written alone (reads asked once vs many
  times); the counters of builtOnSecondUse and the keeper (builds and reads made); pandas 3.0.5 `cumsum`,
  `expanding().mean()`, `expanding().max()` and `groupby().cumcount() + 1` over generated columns
  (tests/tools/generate_running_reference.py).
- Timing as ratios inside one run (the machine is loaded): `yarn bench expandingRanges <rows> calculate` against `yarn bench columnShares <rows> calculate`.
  No test asserts wall-clock time.
