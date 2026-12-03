# fix: ODDLYIELD when no counted day is left before maturity (#516)

## Problem

The generated property "ODDLYIELD answers the yield ODDLPRICE was taken at" fails for some seeds (seed 741521). In every failing case, the basis counts no days from settlement to the end of the odd last period:

- 30E/360 from the 30th to the 31st of a month (the issue's case);
- US 30/360 where the quasi-coupon dates, stepped forward from last_interest one period at a time, land on settlement, so the last period's remaining share is 0 (a 30th stepped through February becomes the 28th, as in the library whose rows Excel recorded).

There the price formula's yield term is multiplied by 0: ODDLPRICE answers the same price at every yield, and no yield can be read back. Microsoft's ODDLYIELD formula divides by that share; the pure function returns NaN or ±Infinity, which the cell shows as `#NUM!`.

## Ground truth

- The ExcelFinancialFunctions library computes ODDLPRICE and ODDLYIELD the same way (`oddLFunc`, stepping `changeMonth` from the previous coupon), and the engine matches its recorded Excel rows.
- None of the recorded rows (oddlprice, oddlyield) has a remaining share of 0, so what Excel answers there is not known. Nothing was checked in real Excel.

## Change

- `oddLastYield` answers `#NUM!` itself when the remaining share is 0, rather than relying on a non-finite number becoming `#NUM!` in the cell. The cell's answer does not change.
- The property states the rule: where ODDLPRICE does not depend on the yield, ODDLYIELD is `#NUM!`; everywhere else it reads the yield back. Seeds are not pinned or narrowed.
- Two explicit cases: the issue's 30E/360 bond, and a US 30/360 bond whose stepped dates land on settlement.

## Verification

- The property over seeds 1–2000, before and after.
- A main-vs-branch comparison of ODDLPRICE and ODDLYIELD cell answers over generated bonds, those with a share of 0 included: no answer changes.
