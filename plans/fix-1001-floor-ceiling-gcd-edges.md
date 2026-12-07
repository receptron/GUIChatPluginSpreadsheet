# FLOOR/CEILING/GCD/LCM edges (#1001, part of #680)

## Rules

`significanceEdge.ts`, pure: the answer FLOOR and CEILING give before rounding anything, or nothing when the
quotient is to be rounded.

1. A zero number is 0, whatever the significance (`FLOOR(0,0)` is 0; recorded for a zero, blank, `FALSE` and
   `"0"` significance).
2. A zero significance is FLOOR's `#DIV/0!`, CEILING's 0 (unchanged).
3. A positive number with a negative significance is `#NUM!` (unchanged).
4. A quotient that overflows is `#NUM!` (recorded `CEILING(9999999999999,1E-307)`; `CEILING(10,1E-307)` stays 10).

GCD and LCM: a negative argument is `#NUM!` before it is truncated, so `-0.00037` is refused.

## Left alone

FLOOR.MATH / FLOOR.PRECISE / CEILING.MATH / CEILING.PRECISE (own path, no recorded case). MULTINOMIAL's
truncate-then-check order (no recorded case).

## Proof

- Census old vs new over every golden of the four targets: the seven IronCalc cases newly match; none lost.
- Differential over generated numbers and significances (zeros, signs, tiny and huge magnitudes): every changed
  answer is a zero number with a zero significance in FLOOR, an overflowing quotient, or a negative argument
  above -1 to GCD/LCM.
- Permanent generated test with a printed seed.
