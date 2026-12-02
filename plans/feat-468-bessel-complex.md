# Bessel functions and complex numbers (part of #468)

## Goal

Add the engineering functions that still answer `#NAME?`: the four Bessel functions and the
complex-number functions.

- Bessel: BESSELI, BESSELJ, BESSELK, BESSELY.
- Complex numbers: COMPLEX, IMABS, IMAGINARY, IMARGUMENT, IMCONJUGATE, IMCOS, IMCOSH, IMCOT, IMCSC,
  IMCSCH, IMDIV, IMEXP, IMLN, IMLOG10, IMLOG2, IMPOWER, IMPRODUCT, IMREAL, IMSEC, IMSECH, IMSIN,
  IMSINH, IMSQRT, IMSUB, IMSUM, IMTAN: every IM* function on Microsoft's list.

## Rules (Microsoft's page for each function)

- **Bessel arguments:** x and n are numbers; text that is no number, or a logical value, is
  `#VALUE!`. n is truncated to an integer; n below 0 is `#NUM!`. BESSELK and BESSELY need x above 0,
  or `#NUM!`.
- **Bessel values:** accurate to the last few digits against high-precision references, not only to
  the digits Microsoft's examples show:
  - J by Miller's backward recurrence, normalised by 1 = J0 + 2(J2 + J4 + …), and Hankel's
    expansion for a large x;
  - Y0 and Y1 by Neumann's expansions over those J values, or Hankel's expansion, then the upward
    recurrence;
  - I by its power series, where every term is positive;
  - K0 and K1 by their series (small x) or Steed's continued fraction (larger x), then the upward
    recurrence.
  - An answer past the largest number is `#NUM!`, as every function's is (#411).
- **Complex text:** `x+yi` or `x+yj`, either part left out (`4i`, `3`, `i`, `-j`), numbers in
  decimal or E form. Anything else is `#NUM!`. A number given directly is a real number, a logical
  value `#VALUE!`, empty text and a blank cell 0.
- **Writing:** each part as General writes a number (#472). A zero imaginary part is left out, a
  zero real part too when the imaginary part is not 0, and an imaginary part of ±1 is written `i` /
  `-i`. The suffix is the inputs' (`i` when none has one). Inputs mixing `i` and `j` are `#VALUE!`.
- **COMPLEX:** the suffix is `i` or `j`, lower case, or `#VALUE!`; left out or empty it is `i`.
- **Errors:** IMDIV by 0 is `#NUM!`. IMLN, IMLOG10, IMLOG2 and IMARGUMENT of 0 are `#NUM!` /
  `#DIV/0!` as documented. IMPOWER of 0 to a power not above 0 is `#NUM!`. The reciprocal functions
  (IMCOT, IMCSC, IMSEC, IMCSCH, IMSECH) at a pole are `#NUM!`.
- **IMPOWER and IMSQRT** go through the polar form, as Excel does: `=IMPOWER("2+3i",3)` is
  `-46+9.00000000000001i` on Microsoft's page.
- **IMSUM and IMPRODUCT** take ranges and arrays; a blank cell among them is skipped.
- Every function but IMSUM and IMPRODUCT is element by element over an array argument.

## Design

- `src/engine/functions/engineeringArguments.ts`: the argument reading engineering.ts already has,
  moved so the new files share it.
- `src/engine/functions/bessel-math.ts`: pure Bessel values.
- `src/engine/functions/complex-math.ts`: pure complex arithmetic, parsing and writing.
- `src/engine/functions/bessel.ts`, `complex.ts`: registration and argument reading.

## Tests

- `tests/engine/test_besselFunctions.ts`: Microsoft's examples, the error rules, values against
  mpmath references (large x, large orders), and generated recurrence properties.
- `tests/engine/test_complexFunctions.ts`: Microsoft's examples, the text forms, the error rules,
  and generated properties: COMPLEX then IMREAL/IMAGINARY round-trips, IMDIV(IMPRODUCT(a,b),b) is a,
  and IMEXP(IMLN(z)) is z.
