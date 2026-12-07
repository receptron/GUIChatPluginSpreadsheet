# MOD exactness and trigonometric functions of huge x (#850, part of #680)

## Problem

Recorded Excel answers that the engine misses, grouped by cause:

1. MOD answers `#NUM!` once |number / divisor| reaches a cap; the engine answers the remainder.
2. MOD's remainder is the exact remainder of the two doubles, signed like the divisor. The engine computes `n - d*FLOOR(n/d)`, which drops low bits when the quotient is large.
3. SIN, COS and TAN answer `#NUM!` from 2^27 in absolute value, as COT, CSC and SEC already do in the engine.
4. ACOSH answers `#NUM!` where x squared overflows (Excel computes ln(x + sqrt(x^2 - 1))).
5. COTH, CSCH and SECH of a huge x are 1, 0 and 0 in IronCalc's Excel-made file; the engine applies the 2^27 limit of the circular reciprocals to them.

## Approach

- `src/engine/excelModulo.ts` (pure): `modulo` moves here from `math-ops.ts`. Divisor 0 stays `#DIV/0!`; a quotient at or past `MOD_QUOTIENT_LIMIT` is `#NUM!`; otherwise the IEEE remainder (`%`, which is exact) plus the divisor when its sign differs from the divisor's. The limit is the recorded boundary: `MOD(1125899999999.5,1)` answers and `MOD(1125900000000,1)` does not.
- `trigonometry-math.ts` (pure): one `CIRCULAR_ARGUMENT_LIMIT` of 2^27 for SIN, COS, TAN, COT, CSC and SEC; the hyperbolic reciprocals drop it and answer 0 rather than -0 when the denominator overflows. ACOSH's domain adds "x squared is finite". The engine keeps `Math.acosh`, which is closer to the exact value than Excel's log form below the overflow.
- Decision (recommended option, recorded on #680): no Mac or Win recording probes COTH/CSCH/SECH past 2^27; IronCalc's recording is followed and Microsoft's page, which states the limit, is not.

## Verification

- census2 old against new over all four targets.
- Old against new differential over generated inputs (every exponent, both signs, near the thresholds, near multiples of the divisor); every changed answer explained by one of the rules.
- Permanent test: the generator plus the properties (MOD equals the exact rational remainder, within the divisor's half-open interval, signed like the divisor; the limits as boundaries).
