# RANK: a text order argument is #VALUE! (#1012)

Part of #680 (census ranking at f3ca663e, row 21, the RANK cause).

## Problem

`=RANK(20, A1:A3, "0")` and `"1"` are `#VALUE!` in Excel (Mac en-US, Mac ja-JP and Win ja-JP agree). The engine
reads the order through `scalarArg`, which turns numeric text into a number, and answers 2.

## Rule (from the recordings)

RANK's order accepts a number of any sign or fraction (not 0 means ascending), TRUE/FALSE and a blank cell (0).
Any text, numeric text included, is `#VALUE!`. An error is itself. The number argument keeps reading numeric
text (`RANK("20", A1:A3, 0)` is 2, recorded), so only the order changes.

## Approach

- `src/engine/rankOrder.ts`: a pure `rankOrderAscending(order)` deciding the rule above from the evaluated value.
- `rankingHandler` (RANK, its alias RANK.EQ, and RANK.AVG) reads order through it.
- RANK.AVG has no recording with a text order; it shares the handler and the argument's meaning, so it follows
  RANK (recommended option, recorded on #680).

## Verification

- census old vs new over every golden on the four targets: the two RANK cases newly match on each Excel target,
  none lost.
- Old/new differential over generated RANK/RANK.EQ/RANK.AVG calls (order as numbers, logicals, blank cells,
  numeric and other text, errors): the only changed answers are text orders, now `#VALUE!`.
- `tests/engine/test_rankOrder.ts`: the rule both ways, the recorded cases, and a generated property with a
  printed seed.
