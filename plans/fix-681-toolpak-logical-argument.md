# fix: an Analysis ToolPak function given a logical answers #VALUE! (#681)

Part of the census in #680 (its row 3).

## Rule

A function from the Analysis ToolPak (`TOOLPAK_FUNCTIONS` in `src/engine/emptyArgumentRefusal.ts`)
answers `#VALUE!` when an argument evaluates to a logical, written (`=EDATE(45000,TRUE)`), from a
cell, or computed (`=QUOTIENT(5,1=1)`). The arguments are read in order: an error before the logical
is answered instead (`=EDATE(1/0,TRUE)` is `#DIV/0!`, `=EDATE(TRUE,1/0)` is `#VALUE!`).

Places that take a logical are exempt: ACCRINT's `calc_method`, and the `.INTL` weekend
(`WORKDAY.INTL(…,TRUE)` reads TRUE as 1; Excel's recorded answers agree with the engine there).

Source: formulon's recorded Mac Excel 365 answers and the Excel-saved values of IronCalc's test
workbooks; formulon's own `atp_arg_error` states the same rule.

## Change

- `src/engine/toolpakLogicalRefusal.ts`: the rule as a pure function. It is given a reader for each
  place and stops at the first error or refused logical, so no later argument is read.
- `src/engine/emptyArgumentRefusal.ts`: exports `isToolPakFunction` so the list stays in one place.
- `src/engine/evaluator.ts`: before a ToolPak function's handler runs, its arguments are read ahead
  in order. Not read: a range of cells, an argument that may answer otherwise when evaluated again
  (a draw, the same test range arguments use), and in a place taking an array anything but one cell
  or a written logical. An argument not read leaves the check undecided, since it may hold an error
  that comes first. Values read are kept for the call, so the handler does not evaluate them again.

## Verification

- Recorded set: old and new engines over every recorded case; no case that matched stops matching.
- Generated formulas: old and new over `tests/engine/formulaGenerator.ts` expressions, and over
  ToolPak calls whose arguments are generated expressions; every changed answer is `#VALUE!` with a
  logical argument before any error.
- `tests/engine/test_toolpakLogicalArgument.ts`: the pure rule both ways, and the recorded cases in
  `tests/engine/fixtures/toolpak-logical-argument-excel.json`.

## Left out

`=BITAND(TRUE,1)` (Excel 1) is a different rule; the other rows of #680.
