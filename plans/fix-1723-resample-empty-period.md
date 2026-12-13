# RESAMPLE's empty period answers as pandas 3.1.2 does (#1723)

## Rule

A period with no dates in it (pandas lays it out between the first and last date) answers through
`emptyWindowAnswer` in `src/engine/functions/empty-window.ts`, the rule ROLLING's empty duration window
uses since #1714, reused rather than copied:

- `SUM`, `COUNT`, `COUNTA` give 0, as pandas' sum, count and nunique do;
- any other registered function gives `#N/A`, as pandas' mean, max, min, median, std, var, first and last give NaN;
- a LAMBDA, or a name that is not a function, is still called on one blank cell.

Checked first with pandas 3.1.2 (a probe over one empty period and one period of NaN rows only).

## Left as it is

- A period holding dates whose values are all blank is not empty: the function still runs over those blank
  cells, as Excel's would (`AVERAGE` `#DIV/0!`, `MAX` 0). pandas answers such a period as an empty one; that is a
  wider change than this issue.
- pandas' `prod` of an empty period is 1, while the shared rule gives `PRODUCT` `#N/A`. Changing the shared rule
  would change ROLLING too; it is recorded as a follow-up, not done here.

## Proof

- The generator moves to pandas 3.1.2 and records each period's row count (`sizes`), so the reference test tells
  an empty period from a period of blanks; the fixture is regenerated.
- Old against new over generated calls (fixed seed, printed): the only cells that change are empty periods'
  with a registered function other than SUM/COUNT/COUNTA; every other cell is identical.
- Unit tests, both directions: each family of function name over an empty period, by-group periods, a LAMBDA,
  and periods of blanks unchanged.
- docs/functions.md and the RESAMPLE description say what an empty period answers.
