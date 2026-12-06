# fix: LINEST, LOGEST, TREND and GROWTH read an error argument as #VALUE! (#789)

Part of #680.

## Rule (from Excel's recordings)

The regression family does not pass an error value through. Every argument is read as a number or a
flag, and an error there is a value that is not one: `#VALUE!`.

- known_y: an error cell is `#VALUE!` (before known_x's shape, as today).
- known_x: a shape that fits no layout is `#REF!` first; then an error cell is `#VALUE!`.
- new_x (TREND, GROWTH): an error cell or an error written is `#VALUE!`, at one new x and at a table.
- const and stats: an error is `#VALUE!`.

The order of the checks does not change; only what an error reads as.

## Change

- `linest-math.ts`: the cell reader answers `#VALUE!` for an error cell, and a pure
  `asRegressionFailure` maps any error to `#VALUE!` for the other readers.
- `linest.ts`: new_x, const and stats go through it.
- `regression.ts`: TREND at one new x, and its const, go through it.

## Proof

- Census old vs new over the recorded goldens: the cases above newly match, none that matched stops.
- Differential over generated calls with an error, text, a logical or a blank in every argument
  place: every changed answer is an error that became `#VALUE!`, nothing else changes.
- Existing tests that pinned the pass-through are updated to the recordings.
