# fix: financial domain limits answer as Excel does (row 7 of #680)

Part of #680. Excel's recorded answers (formulon's Mac Excel 365 goldens and IronCalc's xlsx cached
values) refuse or answer some financial inputs differently from the engine. Every rule below is a
domain or error rule taken from those records; none changes the arithmetic of an answer both sides
already give.

## Rules

- **PMT** refuses a rate of -1 or below and an nper of 0 with `#NUM!` (recorded at rates -3 and -1,
  and nper 0 at rates 0, 0.02 and 0.5). #255 had reasoned `#DIV/0!` for nper 0; the records win.
  PV answers `#DIV/0!` where (1 + rate)^nper underflows to 0, as at a rate of -1.
- **IPMT / PPMT** answer a fractional period in (nper, nper + 1): period 3.9 of 3 is recorded. A whole
  period past nper stays `#NUM!` (period 4 of 3 is recorded); a fractional period at or past nper + 1
  has no record and stays refused, though formulon answers it.
- **CUMIPMT / CUMPRINC** take start_period rounded up and end_period rounded down, and nper as
  written; `#NUM!` for a type other than exactly 0 or 1, or when start passes end once rounded.
- **NPV** reads a reference as Excel does: the first error among its cells is the answer; blanks,
  text and logical values are left out (a blank no longer counts as a zero cash flow).
- **XNPV** refuses a rate at or below 0 with `#NUM!` before reading the flows (recorded at 0, -0.05,
  -0.2036, -0.3, -0.4). Its values must all be numbers (a blank, text or logical is `#NUM!`); a
  negative date is `#NUM!`, one past 9999 `#VALUE!`. XIRR also answers `#NUM!` for a negative date;
  otherwise it reads its values as before.
- **DB** depreciates nothing at a cost of 0, truncates month, takes a period below 1 as the first, and
  takes the period after a fractional life's whole years as the short last one when the first year is
  short. `#NUM!` for a whole life or period of 2^32 years or more (one record plus formulon).
- **DDB** depreciates nothing at a cost of 0.
- **VDB** takes a factor of 0 as straight line from the start, and charges a salvage above cost in the
  first period alone.
- **AMORDEGRC** refuses a rate of 0 and a life (1/rate rounded up) under 3 years; it answers lives
  Microsoft's page lists as refused (rates 0.467, 0.25, 0.2) and a purchase on the first period's
  end. AMORLINC keeps its own purchase check.

The pure rules: `annuityChecks.ts`, `cashFlowCells.ts`, `cashFlowMath.ts`, `depreciation.ts`,
`variableDepreciation.ts`, `acceptsDeclining` in `functions/french-depreciation.ts`.

## Left as they are

- NPER(0, 0, …) stays `#DIV/0!` (#255), and FV at a rate of -1 is unchanged: no record says otherwise.
- NPV leaves out an error written directly (`=NPV(0.1,1/0)` is 0), a #255 decision with no record.
- PRICEMAT with settlement on or before issue (`#NUM!` in Excel): the bond helpers belong to other work.
- XNPV given an array rate (it should lift element by element), IRR and XIRR's iteration (row 8).

## Verification

- `tests/engine/test_financialDomain.ts`: each pure rule, inputs taken and refused.
- `tests/engine/test_financialDomainExcel.ts` runs `fixtures/financial-domain-excel.json`, the
  recorded cases this fixes (each fails on main).
- Old and new engines over every recorded case the census harness runs: nothing that matched stops
  matching. Over generated calls of each changed function, every changed answer falls under a rule
  above.
