# Bond and security functions (part of #468)

These answer `#NAME?` today. They share one set of day-count conventions, so they come as one family.

## Functions

- **Coupon dates:** COUPDAYBS, COUPDAYS, COUPDAYSNC, COUPNCD, COUPNUM, COUPPCD.
- **Coupon bonds:** PRICE, YIELD, DURATION, MDURATION, ACCRINT.
- **Securities paying at maturity:** PRICEMAT, YIELDMAT, ACCRINTM.
- **Discounted securities:** DISC, INTRATE, RECEIVED, PRICEDISC, YIELDDISC.
- **Treasury bills:** TBILLEQ, TBILLPRICE, TBILLYIELD.

Left out, with the reason in the PR: ODDFPRICE, ODDFYIELD, ODDLPRICE, ODDLYIELD (odd first or last periods need their own quasi-coupon arithmetic), AMORDEGRC and AMORLINC (French depreciation with their own rounding rules). Each is its own change.

## Rules

- **Day counts (`src/engine/bondDayCount.ts`, pure):** basis 0 US 30/360 (NASD, with Excel's end-of-February rules), 1 actual/actual, 2 actual/360, 3 actual/365, 4 European 30/360.
  - Coupon dates step back from maturity by 12 / frequency months. When maturity is the last day of its month, every coupon date is the last day of its month.
  - The previous coupon date is the first such date on or before settlement; the next is the one after it. COUPNUM counts the coupons from the next one to maturity.
  - The rules follow the ExcelFinancialFunctions library (fsprojects), which is tested against Excel, and Microsoft's pages. Where the two disagree, or the rule is a known Excel quirk, it is listed in the PR's Items to Confirm.
  - The 30/360 helpers already in `dayCount.ts` (YEARFRAC, DAYS360) are shared where the rule is the same. YEARFRAC's answers must not change; a differential against main shows it.
- **Formulas (`src/engine/bondMath.ts`, pure):** Microsoft's formulas. YIELD with more than one coupon left is the root of PRICE − price, found by bracketing and bisection refined by Newton steps; with one coupon or less, Microsoft's closed form.
- **Errors:** as Microsoft's pages give them.
  - A date that is no date is `#VALUE!`.
  - Settlement on or after maturity, a frequency other than 1, 2 or 4, or a basis outside 0–4 is `#NUM!`. Frequency and basis are truncated.
  - Each function's documented range checks (a rate below 0, a price or redemption not above 0, and the like) are `#NUM!`.

## Arguments (`src/engine/functions/bonds.ts`)

- Dates are read as the date functions read them (a date written as text is that date) and truncated.
- Numbers are read as the other financial functions read them.
- Every function joins the elementwise list.

## Tests (`tests/engine/test_bondFunctions.ts`)

- Microsoft's example for each function.
- The documented errors.
- Generated properties:
  - PRICE(YIELD(p)) = p with more than one coupon left;
  - COUPDAYBS + COUPDAYSNC = COUPDAYS for basis 1;
  - COUPPCD ≤ settlement < COUPNCD;
  - COUPNUM equals the coupons stepped from the next coupon date to maturity.

## README

The new names join the Financial list, with a sentence on the day-count bases.
