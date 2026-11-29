# feat: DAYS360 and YEARFRAC (#245)

YEARFRAC was #NAME?, and DAYS360 was not even read as a call (its name ends in digits, so it
looked like a cell reference): the formula came back as its text.

- `dayCount.ts` (pure): `days360` with the US method (a start on a month's last day is the 30th;
  an end on the 31st is the 30th only after a start on the 30th, otherwise it counts as the next
  month's 1st) and the European one (a 31st is the 30th at either end). `yearFraction` with bases
  0–4 (truncated; another is #NUM!), the dates in either order. Bases 0 and 1 follow the algorithm
  Excel is known to use (D. A. Wheeler's YEARFRAC analysis): basis 0 moves February ends, basis 1
  divides by the year the span lies in (366 when a 29 February is in a span of up to a year) or the
  average length of the years it touches.
- `functions/day-count.ts`: the handlers; dates are read as the other date functions read them.

Not verified against Excel: whether DAYS360's US method also moves an end on the last day of
February (Microsoft's page says "the last day of a month"; Excel's DAYS360 is known to move only
the 31st, which is what is done here).

Verification: `tests/engine/test_dayCount.ts`, with Microsoft's worked examples for both
functions and a generated check of basis 1 over spans inside one year.
