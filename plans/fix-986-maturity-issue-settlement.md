# fix: PRICEMAT and YIELDMAT refuse issue on or after settlement (#986)

Part of #680 (census refresh rows 12 and 14).

## Defect

PRICEMAT and YIELDMAT checked only settlement before maturity and the rate/price ranges. With the issue
date on or after settlement they computed a number from a negative or zero accrual, where Excel answers
`#NUM!`. A blank settlement cell reads as 0, which is before any issue date, so the row 12 cases
`PRICEMAT(B2,…)` / `YIELDMAT(B2,…)` are the same defect.

## Rule

Recorded on Mac en-US, Mac ja-JP and Win ja-JP: issue after settlement and issue equal to settlement are
`#NUM!`, and every recorded case answering a number has issue before settlement. ACCRINTM already asks
issue before settlement. So PRICEMAT and YIELDMAT answer only when issue < settlement < maturity.

## Change

- `maturityTerms.ts` (pure): whether issue, settlement and maturity are in that strict order.
- `maturityHandler` in functions/bonds.ts checks it beside the existing range checks. All are `#NUM!`, so
  the order of the checks does not change any answer.

## Proof

- Census old vs new over all four targets.
- Old-vs-new differential over generated PRICEMAT/YIELDMAT arguments: every changed answer is `#NUM!`
  with issue on or after settlement.
- Permanent tests: every recorded PRICEMAT/YIELDMAT case of the three targets, the pure rule in both
  directions, and a generated property (seed printed).
