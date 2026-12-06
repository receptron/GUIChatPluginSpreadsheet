# Coupon dates before 1900-01-01 (#748, part of #680)

## Problem

When the coupon schedule walked back from maturity has its previous coupon date before 1900-01-01
(settlement at serial 1 or 0), Excel's recorded answers differ from the engine: COUPPCD reports 0,
COUPDAYBS accrues from 0, COUPNUM and PRICE / YIELD / DURATION / MDURATION are `#NUM!`, and the
actual/actual period length counts the early date from 1899-12-30. The last one regressed with #683,
whose 1900 serial model places a date before 1900 one serial lower (the phantom 1900-02-29 shift).

## Rule (derived from the `coupon_calendar_floor` golden)

- A coupon date is before Excel's calendar when its serial is below 1 (1900-01-01).
- Such a previous coupon date is reported as 0 (COUPPCD) and accrued from 0 (COUPDAYBS).
- COUPNUM and the bond functions built on the schedule answer `#NUM!`.
- Basis 1's period length counts such a date one serial higher (from 1899-12-30). Inside the
  calendar the serials are used as they are, phantom day included (the 1900-07-01 control).
- COUPNCD and COUPDAYSNC are unchanged; they already match.

## Change

- `src/engine/couponCalendar.ts`: the pure rule (before-calendar test, reported date, actual/actual
  day number).
- `src/engine/bondDayCount.ts`: `daysBeforeSettlement` accrues from the reported date, and a new
  `couponDaysAnswer` gives COUPDAYS its basis-1 length; `couponDays` itself is unchanged.
- `src/engine/functions/bonds.ts`: COUPPCD reports the floored date; COUPNUM, PRICE, YIELD,
  DURATION, MDURATION answer `#NUM!` for a schedule starting before the calendar.
- The odd-coupon functions are left as they are: no recorded case covers a quasi-coupon period
  before 1900, and changing only the period length there would mix the two day numberings inside
  one price.

## Verification

- Census (census2 harness) old vs new over the coupon and financial goldens: the row's cases match,
  none that matched before fails.
- Old-vs-new differential over generated settlement / maturity / frequency / basis near 1900 for the
  COUP* family, PRICE, YIELD, DURATION, MDURATION and the odd-coupon functions; every changed answer
  is explained by the rule. The generator and property stay as a permanent test.
