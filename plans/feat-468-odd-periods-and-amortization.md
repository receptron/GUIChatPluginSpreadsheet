# Odd-period bonds and French depreciation (part of #468)

ODDFPRICE, ODDFYIELD, ODDLPRICE, ODDLYIELD, AMORDEGRC and AMORLINC answer `#NAME?` today. #491 left them out; they build on its day counts.

## Rules

- **Odd periods (`src/engine/oddCouponMath.ts`, pure):** Microsoft's formulas for an odd short or long first period and an odd last period, over quasi-coupon periods, with the day counts of `bondDayCount.ts`. Where a page leaves a choice open, Excel's as the ExcelFinancialFunctions library (fsprojects) encodes it.
  - ODDFYIELD is the yield ODDFPRICE answers the price at, found by bracketing and bisection as YIELD is.
  - ODDLYIELD is Microsoft's closed form.
- **French depreciation (`src/engine/frenchDepreciation.ts`, pure):** AMORLINC is straight-line with a prorated first period; AMORDEGRC applies the coefficient for the asset's life (1/rate) and rounds each answer to a whole number, as Excel does.
- **Errors:**
  - ODD functions: Microsoft's list. A date that is no date is `#VALUE!`. `#NUM!` for: the date order broken (maturity > first_coupon > settlement > issue, or maturity > settlement > last_interest), rate below 0, yld below 0, pr or redemption not above 0 (as PRICE and YIELD), a frequency other than 1, 2 or 4, a basis outside 0–4.
  - ODDFPRICE and ODDFYIELD also need first_coupon on maturity's coupon schedule. Microsoft's page does not say this; the library does, and it is listed in the PR for checking.
  - AMORLINC and AMORDEGRC: Microsoft's pages list only the lives AMORDEGRC refuses. The library's checks (cost and salvage at least 0, salvage below cost, period and rate at least 0, purchase before the first period's end, basis 2 refused) are used and listed in the PR for checking.
- Dates, frequency and basis are read and truncated as the bond functions read them.

## Arguments

The reading the bond functions use (`functions/bonds.ts`) moves to `functions/bondArguments.ts`, unchanged, and the new functions use it. A run over the bond tests and the recorded bond data before and after the move shows the same answers.

## Tests (`tests/engine/test_oddBondsAndAmortization.ts`)

- Microsoft's example for each function.
- Rows Excel recorded, from the library's test data.
- The documented errors.
- Generated properties: ODDFYIELD inverts ODDFPRICE, ODDLYIELD inverts ODDLPRICE; AMORLINC's periods add up to no more than cost less salvage.

## README

The new names join the Financial list; the sentence saying they are not included goes.
