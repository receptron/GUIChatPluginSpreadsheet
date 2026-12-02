# Engineering functions: base conversions, bit operations, DELTA, GESTEP, ERF (part of #468)

## Goal

Add the engineering functions that answer `#NAME?` on main and that an agent building a technical
workbook reaches for first:

- Base conversions: BIN2DEC, BIN2HEX, BIN2OCT, DEC2BIN, DEC2HEX, DEC2OCT, HEX2BIN, HEX2DEC,
  HEX2OCT, OCT2BIN, OCT2DEC, OCT2HEX.
- Bit operations: BITAND, BITOR, BITXOR, BITLSHIFT, BITRSHIFT.
- DELTA, GESTEP.
- ERF, ERFC, ERF.PRECISE, ERFC.PRECISE.

The rest of #468 (financial, database, information, text, Bessel, complex numbers) is separate.

## Rules (Microsoft's page for each function)

- **Widths:** binary 10 bits, octal 30 bits, hexadecimal 40 bits, each written in at most 10
  characters, the top bit the sign (two's complement).
- **Reading:** a binary, octal or hex argument is read as text (a number as its text); more than 10
  characters, or a character outside the radix, is `#NUM!`. A decimal argument is a number,
  truncated; text that is no number is `#VALUE!`.
- **Writing:** the value must fit the target's signed range, or `#NUM!`. A negative value is written
  in 10 characters, its two's complement, and `places` is ignored. Otherwise the shortest digits,
  padded with zeros to `places`; `places` is truncated, nonnumeric is `#VALUE!`, and a result
  longer than `places`, or `places` below 1 or above 10, is `#NUM!`.
- **Bits:** arguments are whole numbers from 0 to 2^48−1, or `#NUM!`; a shift's size is at most 53
  either way, and a negative shift goes the other way.
- **DELTA / GESTEP:** 1 or 0; the second argument defaults to 0.
- **ERF:** `ERF(a)` is erf(a), `ERF(a, b)` is erf(b) − erf(a), negative bounds allowed. ERFC is
  1 − erf. The difference of two bounds on one side is taken from erfc, so no digits cancel in the
  tails; erf near 0 from its series, so it never underflows to 0.

## Design

- `src/engine/functions/engineering-math.ts`: pure rules (no registry): reading and writing in a
  radix, the bit operations, erf and erfc.
- `src/engine/functions/engineering.ts`: registration, reading the arguments.
- Every one is element by element over an array argument (registry list).

## Tests

`tests/engine/test_engineeringFunctions.ts`:

- each page's examples, and its error cases;
- generated round trips: DEC2X then X2DEC is the identity over each target's range, X2Y then Y2X
  likewise where both hold the value;
- bit operations against BigInt over generated values;
- ERF and ERFC against high-precision reference values (mpmath) in the tails and near 0.
