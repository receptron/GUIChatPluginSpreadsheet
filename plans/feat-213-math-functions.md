# feat: math functions (#213)

PRODUCT, SUMSQ, QUOTIENT, MROUND, EVEN, ODD, FACT, FACTDOUBLE, COMBIN, PERMUT, GCD, LCM, SIN, COS,
TAN, ASIN, ACOS, ATAN, ATAN2, SINH, COSH, TANH, ASINH, ACOSH, ATANH, RADIANS, DEGREES and SQRTPI
were missing (#NAME?).

- `integer-math.ts` / `trigonometry-math.ts` (pure): each rule with Excel's domain — arguments
  truncated where Excel truncates, #NUM! outside the domain, #DIV/0! for a zero divisor and
  ATAN2(0,0). QUOTIENT's quotient goes through 15 significant digits first, as `toMultiple` does
  for FLOOR, so `QUOTIENT(0.3,0.1)` is 3; MROUND rounds the quotient as computed, matching
  Microsoft's own examples (`MROUND(6.05,0.1)` is 6.0, `MROUND(1.3,0.2)` 1.4), and only the
  product goes to 15 digits.
- `more-mathematical.ts`: PRODUCT / SUMSQ / GCD / LCM read their arguments as SUM does
  (`overNumbers`); the others read each argument as a number (`numberArg`), the first error
  answering.

Out of scope: Excel's #NUM! for SIN / COS / TAN of an argument past 2^27; results show at full
double precision (`SIN(PI()/6)` is 0.49999999999999994), a display question for every function.

Verification: tests/engine/test_moreMathematical.ts; test_documentedFunctions.ts checks the README.
