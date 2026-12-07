# Which argument's error wins, rest (#865, part of #680)

## Goal

Row 7 of the census refresh at 89e74dee: the recorded Excel answers (Mac 365 ja-JP; IRR and MIRR also
Mac en-US) where a function answers another argument's failure than Excel does. Locale splits follow
Mac ja-JP.

## Rules, from the recordings

- **An array argument that is one error value is that error, read first.** SORT, SORTBY, UNIQUE,
  WRAPCOLS, WRAPROWS, EXPAND and ARRAYTOTEXT answer the error of their array argument when the whole
  argument is one error (a cell holding one, or an error written there), before any later argument's
  failure. SORTBY reads its arguments in order (array, by_array1, order1, …), each pair only once
  the earlier ones have not failed, and checks that the by_arrays fit the array and that each order
  is 1 or -1 only after all of them: `SORTBY(B1:B3,A2,1)` with A2 `#N/A` is `#N/A`, not the size
  mismatch's `#VALUE!`. (Before, every pair was read at once, so an error written in a later pair,
  `1/0`, won over an earlier pair's failure.) An error inside a range of several cells is no failure of the
  argument: it is sorted, wrapped or padded as a value, as now. CHOOSECOLS, CHOOSEROWS, TAKE, DROP,
  FILTER, TOCOL, TOROW and TRIMRANGE are recorded the other way (their later argument's error first)
  and stay.
- **TEXTJOIN reads ignore_empty before the delimiter**, then the texts.
- **MID and MIDB convert start_num before num_chars is read**: start_num text that is no number is
  `#VALUE!` ahead of num_chars's error, as the two-number functions recorded in `error_order` read
  left to right. A start_num that converts but is out of range (below 1) is still checked after
  num_chars, as now (not recorded otherwise).
- **PHONETIC of a cell holding an error is `""`**: an error has no reading.
- **PERCENTOF answers `#NUM!` for an error read from a reference or an array** (a cell, a cell of a
  range, an element of an array constant); an error written as the argument itself passes
  (`PERCENTOF(#N/A,10)` is `#N/A`). The first failure left to right still wins. #ERROR!, the engine's
  refusal, stays, as `functions/referencedError.ts` keeps it (`isRefusal`, shared with PHONETIC).
  GROUPBY and PIVOTBY hand PERCENTOF arrays, so an error among their values now reads `#NUM!` there
  too (not recorded either way).
- **IRR and MIRR read their rates before the values.** IRR's guess, then the values; MIRR's finance
  rate, reinvest rate, then the values. Values that are one error value are `#VALUE!` for IRR and that
  error for MIRR. Values of several cells holding an error are not recorded and keep today's reading.

## Design

- `src/engine/functions/soleError.ts`: `soleErrorOf(table)`, the error a table that is exactly one
  error value stands for, else null; `soleErrorOfCells(cells)` for a list. Pure.
- TEXTJOIN and MID need only their reads reordered in the handler (each read already returns its
  failure); no new rule file.
- PERCENTOF: `collectNumbersOrError` gains an optional reading of a collected error (identity by
  default), and PERCENTOF passes `percentOfError` (percent-of-math.ts, pure).
- IRR / MIRR: `soleErrorOfCells` over the values' raw cells, after the rates are read.

## Proof

- census2 over all four targets, old (origin/main) vs new: the row's cases newly match, none that
  matched stops.
- An old/new differential over generated argument mixes (error position × error kind × shape) for
  every touched function, every changed answer explained by one rule above.
- A permanent test (`tests/engine/test_errorOrderRest.ts`) carrying the generator and the property,
  and the recorded cases as a fixture.
