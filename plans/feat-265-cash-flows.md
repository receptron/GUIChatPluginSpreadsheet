# feat: CUMIPMT, CUMPRINC, MIRR, XNPV and XIRR (#265)

All five were #NAME?: a loan's interest and principal between two periods, and the value and
return of cash flows, financed and reinvested or on irregular dates.

- `cashFlowMath.ts` (pure), as Microsoft's pages define each: CUMIPMT / CUMPRINC sum IPMT / PPMT
  over the whole periods start…end (#NUM! for a rate, nper or pv at or below 0, periods out of
  order or range, a type but 0 or 1); MIRR (#DIV/0! without both an inflow and an outflow); XNPV
  discounting by the days since the first date over 365 (#NUM! when the counts differ or a date
  comes before the first); XIRR by Newton's method on XNPV (#NUM! without both signs, or when it
  does not settle).
- `functions/cash-flows.ts`: the handlers. MIRR reads its values as IRR does; XNPV and XIRR read
  every cell of their values and dates, an error being the answer and anything but a number
  #VALUE!. `NEWTON_MAX_ITERATIONS` and `NEWTON_TOLERANCE` are shared with IRR.

Verification: `tests/engine/test_cashFlows.ts`, with Microsoft's worked examples for all five,
and a generated check that XNPV at XIRR's rate is 0 and that CUMIPMT + CUMPRINC over a whole
loan pays its payments.
