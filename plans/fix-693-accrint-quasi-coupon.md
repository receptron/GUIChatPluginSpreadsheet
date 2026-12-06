# fix: ACCRINT on Excel's quasi-coupon periods (#693, #680 row 6)

## Goal

ACCRINT answers as Excel's recorded answers do (formulon's Mac 365 goldens, IronCalc's workbooks) when settlement is after `first_interest`, when `first_interest` is before issue, and with `calc_method` FALSE.

## Approach

Port Formulon's `accrint_periods` (src/eval/builtins/financial_accrual.cpp, Apache-2.0) into `src/engine/accruedInterest.ts`, on the coupon-date helpers the bond functions already share (`shiftMonths`, `serialOf`, `us360Days`, `european360Days` in `bondDayCount.ts`). Credit it in THIRD_PARTY_NOTICES.

The rules, each a small pure function:

- The period holding settlement: with `calc_method` TRUE and settlement after `first_interest`, walk forward from `first_interest`; otherwise the period ending at `first_interest`.
- Its share: days from its start (or issue, when later) to settlement, over 360/frequency (365/frequency on basis 3), or on actual/actual the actual length of the period ending at `first_interest` when settlement is later than it.
- Walking back to issue: each whole period 1 (TRUE) or 0 (FALSE); the period holding issue its part after issue, over its own length (30/360 with both ends moved on bases 0 and 2).
- A grid date before serial 1 answers `#NUM!`.

## Verification

- Census harness over every recorded case (formulon en-US and ja-JP goldens, IronCalc): old engine against new. No case that matched may stop matching.
- Function-level differential, old `accruedInterest.ts` beside the new one over generated terms; every changed answer is put in a named cause, and no case may fall outside them.
- The fixed recorded cases go into `tests/engine/fixtures/accrint-excel.json`, with a test that runs them.
- Unit tests on `accruedCoupons`, normal and abnormal inputs.
