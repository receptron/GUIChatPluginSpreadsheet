# fix: walk and budget tests count reads instead of timing them (part of #1383)

## Problem

Four test files assert a wall-clock budget around a walk over adversarial input:
`tests/core/test_cfbStreams.ts`, `test_errorOrigins.ts`, `test_odsWorkbook.ts`, `test_unlockedCells.ts` (#1383, table on #1371).
Under load such a test can fail with nothing wrong; on a fast machine it can pass with the guarded rule gone.

## What the tests guard, and what replaces the clock

- **`cfbStreams`**: a sector chain is followed once per sector (`sectorChain`), and the directory tree is walked once per entry (`rootEntries`).
  - `sectorChain` already takes its successor function: a generated property counts the calls, which must equal the chain's length, with no sector twice, against a reference walk. The counter fails the test past the limit instead of looping.
  - `rootEntries` is exported (with its `DirectoryEntry` type), unchanged, and walked over a ring of entries behind a read-counting proxy.
  - The two whole-file tests keep their files and assert structure: the looping stream holds at most the loop's sectors, and the directory names are distinct.
- **`errorOrigins`**: each erroring cell is walked once (remembered origins) and found by halving a sorted column. The cells are given behind a read-counting proxy; reads must stay within a few per cell per halving of the sheet.
- **`odsWorkbook`**: blocks are placed in one pass, not searched for each cell. The blocks are given behind a read-counting proxy; reads must stay within a fixed number per covered cell.
- **`unlockedCells`**: the look budget (ten looks per cell that may be listed). The test owns the figure and checks its exact edge: a new cell on the last look is listed, one look later the listing is cut.

`tests/core/readBudget.ts` is the shared proxy: it counts named property reads and throws past its limit, so a quadratic walk fails at once.

## Evidence required

- Old-vs-new differential for `cfbRoot` (the only source change is `export`).
- Mutations: sector or entry visited again or without a check, range limit dropped, look budget removed or moved by one either way or tenfold, origins not remembered, column scanned from the top, a scan of every cell per step, a block search per cell; each turns the tests red.
