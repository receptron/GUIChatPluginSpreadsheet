# VDB, FVSCHEDULE, PDURATION, RRI, ISPMT, DOLLARDE and DOLLARFR (part of #468)

These seven financial functions need no bond day-count conventions, yet answer `#NAME?` today.

## Rules (pure: VDB in `src/engine/variableDepreciation.ts`, the rest in `src/engine/moreFinancialMath.ts`)

- **VDB(cost, salvage, life, start, end, [factor], [no_switch])**: declining balance between two periods, possibly fractional.
  - It switches to straight line when straight line is larger, unless `no_switch` is TRUE.
  - Without the switch, it is the sum of each period's DDB, with the first and last periods taken in part.
  - With the switch, it follows the original OpenOffice rule that Excel, Gnumeric and Google Sheets share:
    - the schedule up to `start` is spent, then the schedule over what is left runs for `end − start` periods, the last one in part;
    - a fractional start past half the life, with factor above 1, moves back to the half (and the span with it), the straight line spread over one more period.
    - So with the switch, VDB does not add up over fractional spans, as in Excel. LibreOffice changed this in 5.3 (bug 101204) and differs from Excel there.
  - `#NUM!` when cost is not positive (as DDB refuses it), salvage is negative or above cost, life is not positive, start is negative, end is before start or past life, or factor is not positive.
- **FVSCHEDULE(principal, schedule)**: principal times the product of (1 + rate).
  - The schedule is a range, an array or one value.
  - A blank cell is 0. An error is the answer. Anything else that is not a number is `#VALUE!` (Microsoft's page).
  - Empty text `""` is blank only when the schedule is a reference: a blank cell reaches the handler as `""`. In an array or a calculation, `""` is text and so `#VALUE!`. A cell whose formula answers `""` reads as blank, since the engine can't tell the two apart.
- **PDURATION(rate, pv, fv)**: (ln fv − ln pv) / ln(1 + rate). `#NUM!` unless all three are positive.
- **RRI(nper, pv, fv)**: (fv / pv)^(1 / nper) − 1. `#NUM!` when nper is not positive, pv is 0, or the ratio is negative.
- **ISPMT(rate, per, nper, pv)**: pv × rate × (per / nper − 1). `#DIV/0!` when nper is 0. No range check on per, as in Excel.
- **DOLLARDE(fractional_dollar, fraction)** and **DOLLARFR(decimal_dollar, fraction)**:
  - The fraction is truncated. Below 0 is `#NUM!`; from 0 up to 1 is `#DIV/0!`.
  - The fractional part is scaled by 10^digits / fraction, or its inverse. "digits" is the number of decimal digits of fraction − 1, as `CEILING(LOG10(fraction))` gives for a whole number.

## Arguments (`src/engine/functions/more-financial.ts`)

- Read as the depreciation functions read them: numbers, an error is the answer, and text that is no number is `#VALUE!`.
- The scalar functions join the elementwise list in `registry.ts`. FVSCHEDULE is elementwise in its principal only.

## Tests (`tests/engine/test_moreFinancial.ts`)

- Microsoft's worked examples for each function.
- Each documented error.
- Generated properties:
  - VDB over 0…a plus a…b equals VDB over 0…b: at any bounds without the switch, at whole periods with it. Over 0…life with the switch, it equals cost − salvage.
  - PDURATION(RRI(n, pv, fv), pv, fv) = n.
  - DOLLARDE(DOLLARFR(x, f), f) = x.

## README

- Add the seven names to the Financial list.

## Unverified

- None of this was checked in real Excel.
- VDB's partial-period rule follows the documented examples (including `VDB(2400,300,10,0,0.875,1.5)` = 315).
