# fix: IRR, XIRR, MIRR and RATE find the roots Excel finds (row 8 of #680)

Part of #680. Excel's recorded answers (formulon's Mac Excel 365 goldens and IronCalc's xlsx cached
values) differ from the engine's for XIRR, IRR, MIRR and RATE in two ways: one side finds a root the
other does not, and the last digits of a root both find differ.

## Which side is right

Each recorded root was checked against the exact root, computed independently with
`scipy.optimize.brentq` on the NPV (`r8/trueroot.py` in the session scratchpad). Excel's XIRR stops
its bisection once the bracket is within 1e-8 of the rate, and IRR and RATE stop their secant search
within 1e-7, so Excel's last digits are off: `XIRR` of -1000 then 1100 a year later is
0.09999999403953552 in Excel, and the exact rate is 0.1. The engine is not made worse to copy those
stopping points. Instead:

- **Root choice follows Excel.** `rateSearch.ts` ports Excel's searches as formulon documents them:
  IRR's alternating secant search in u = -rate / (1 + rate), restarted from 0.1, -1/11 and 2;
  XIRR's search, which negates a positive guess when the first value outweighs the rest, bisects
  toward -1 from a negative guess, and doubles a positive one until the sign changes. Run alone they
  reproduce Excel's recorded digits exactly (`test_rateSearch.ts`).
- **Then the root is polished.** Newton steps carry the point Excel's search settles on to the
  double nearest the root, while each step lowers the NPV's magnitude.
- **A root must be one.** The polished rate is answered only above -1 and when the NPV there is
  within 1e-8 of the total size of its terms. Excel's XIRR settles on its bracket alone from a positive
  guess, so it can answer a rate where the NPV is far from 0; the engine does not.
- **Where Excel's search fails**, Newton's method from the guess, as the engine ran before, is
  tried next. It keeps the roots the engine already answered. For XIRR it is not tried when a date
  comes before the first, which the engine refused before.

## Domain rules taken from the records

- IRR: `#VALUE!` for a guess at or below -1; `#NUM!` without both a positive and a negative value.
- RATE: `#VALUE!` for a guess at or below -1; `#NUM!` for a rate at or below -1.
- XIRR: `#NUM!` for a guess at or below -1; `#N/A` for a single value; later dates before the first
  are taken, discounted with a negative exponent (XNPV still refuses them).
- MIRR: -1 for outflows alone; a finance rate of -1 when the only outflow is the first; `#NUM!`
  when the root is not real. A reinvestment rate of -1, a value meeting a zero discount factor, and
  outflows that discount to 0 stay `#DIV/0!`, as before (no record).

## Left as they are

- RATE's own Newton iteration: no recorded case needs it changed. Where the exact root is 0, the
  engine's answer is closer to it than Excel's.
- Cases where Excel answers `#NUM!` but a root exists and the engine finds it (XIRR from a guess
  that leads Excel's search away from the root): the engine keeps the root.
- XIRR of {-2.5, -4, 1.5} yearly from 0.1: Excel answers 2.98e-9, where the NPV is -5, not 0. The
  engine answers `#NUM!`, though a root exists near -0.686.
- Reading the arguments (an array guess lifting element by element, a blank cell as the values, a
  logical guess for XIRR): other rows of #680.

## Verification

- `tests/engine/test_rateSearch.ts`: each search, the polish and the root test, taken and refused.
- `tests/engine/test_cashFlows.ts`, `tests/engine/test_financialMath.ts`: the domain rules.
- `tests/engine/test_iterativeRootsExcel.ts` runs `fixtures/iterative-roots-excel.json`, the
  recorded cases this fixes (each fails on main).
- Old and new engines over every recorded case the census harness runs: nothing that matched stops
  matching. Over generated cash flows, every changed answer is explained and both sides' distance
  from the exact root is measured.
