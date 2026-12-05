# perf: decide each referenced cell's date display once (#559)

## Problem

The display pass asks, for every formula cell, whether its number shows as a date
(`formulaShowsDate`). It follows the chain of first references until a date format, a date
function or a repeat. A running total (`=C{r-1}+B{r}`) makes that chain the whole column above
the cell, so the pass walks the column once per row, and each step copied the set of cells seen.
The running-total benchmark spends most of its time there.

## Change

- `src/engine/dateDisplay.ts`: `dateDecision(source)` returns a decision that remembers, per
  referenced cell, whether it leads to a date. The answer for a cell depends on that cell alone:
  the walk from it is one fixed chain, and in a loop every member sees the same loop. A cell met
  again while its own chain is being followed answers false, as the set of cells seen did.
  `formulaShowsDate` stays as a one-call decision.
- `src/engine/calculator.ts`: one decision per display pass, shared by plain and spilled cells.
- `tests/bench/largeWorkbooks.ts` and `yarn bench`: the on-demand benchmark from #559.

## Verification

- Differential, old `formulaShowsDate` (verbatim copy) against the shared decision, over
  generated workbooks with chains and loops of first references across sheets.
- Differential, whole `calculateWorkbook` results of the base tree against this tree over
  generated workbooks with date formats, date functions, spills and lookups.
- Each harness checked against planted mutations, which it reports.
- Permanent test: a shared decision answers each formula as a fresh decision does, in forward
  and reverse order, over generated workbooks; and a long running total reads each cell once.
