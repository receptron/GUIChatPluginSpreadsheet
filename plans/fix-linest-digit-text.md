# LINEST / LOGEST / TREND / GROWTH: a cell of digit text is #VALUE! (#1052)

Part of #680 (census row 8 of the ad9e3bac grouping).

## What Excel records

`matrix_bool_operand` on Mac ja-JP: known_y, known_x or new_x holding a logical, text, digit text (`="2"`),
nothing or empty text makes LINEST, LOGEST, TREND and GROWTH answer `#VALUE!`. The engine already refused
all but digit text, which it read as its number.

## Change

The regression readers test each cell with `isRangeNumber` (a number only, as SUM reads a range) in place of
`holdsNumber` (a number, or text that reads as one): known_y and known_x (`linest-math.ts`), new_x
(`linest.ts`), TREND at one x (`regression-math.ts`) and TREND's one new_x read from a cell or an array
(`regression.ts`). A number typed into a cell is already a number when the cell is read, so typed data is
unaffected.

Decision (recommended option, unrecorded): text written straight into known_y or known_x (`LINEST("2")`)
is read as a one-cell table of text, so it is `#VALUE!` too. TREND's one new_x written as a value keeps
its scalar reading (`TREND(…,"2")`), as before.

## Proof

- Recorded cases: every LINEST / LOGEST / TREND / GROWTH case of `matrix_bool_operand` and its control file,
  text written as a formula so the cell holds text.
- Generated test: one cell that is not a number, in any place a function reads, makes the fit `#VALUE!`;
  the same place typed as a number fits (seed printed).
- Census, main vs branch, over every golden naming these functions on the four targets.
- Old/new differential over generated calls: every changed answer has digit text in a place read as a
  table.

## Out of scope

FORECAST.ETS and the other time-series readers (`time-series.ts`) share the `holdsNumber` test; nothing is
recorded for digit text there.
