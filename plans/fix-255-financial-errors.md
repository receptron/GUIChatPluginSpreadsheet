# fix: the annuity functions and NPV check what Excel checks (#255)

An answer with no finite value left the cell empty (NPER(0,0,1000), PV(-1,…), NPV(-1,…)); IPMT
and PPMT answered for a period outside 1…nper; a type of 2 was used as 2; NPV counted a text
argument as a zero cash flow; and an argument's error or non-numeric text was read as 0.

- `annuityChecks.ts` (pure): `paymentTiming` (any type but 0 is 1), `periodInRange`
  (1…nper), `annuityAnswer` (a finite value; else #DIV/0! where the formula divides by zero —
  a rate of -1, NPER with no rate and no payment, PMT over no periods — and #NUM! otherwise).
- `functions/financial.ts`: arguments are read with `toScalarNumber`, so an error is the answer
  and non-numeric text #VALUE!; FV, PV, PMT and NPER share `annuityHandler`; IPMT / PPMT check
  the period; NPV keeps only numbers among the values written directly, as Microsoft's page says
  (ranges were already numbers only).

Verification: `tests/engine/test_annuityChecks.ts`. Old and new engines over generated ordinary
arguments (finite rates, type 0 or 1, a period in range; FV, PV, PMT, IPMT, PPMT, NPER, NPV):
every difference was an answer the old engine left empty (a payment too small to ever pay off,
in NPER), now #NUM!.
