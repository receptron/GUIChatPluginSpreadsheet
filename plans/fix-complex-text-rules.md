# Complex numbers follow Excel's reading and error rules (#708, part of #680 row 21)

## Rules (from the recorded Excel answers)

1. A blank cell given to IMSUM / IMPRODUCT — directly or inside a range — reads as 0; it is not skipped.
2. Complex text is read in one place (`parseComplex`): the text ends in `i`/`j` or is a real number; the
   real part and the imaginary size are each read as VALUE reads text (spaces, `%`, dates), the split is
   the first `+`/`-` past the start where both sides read, and the size may carry its own sign.
   VALUE's own range applies: a part past 1E+308 or written with a too-small exponent is refused, and one
   below the smallest normal number reads as 0.
3. Suffixes that mix: IMSUB / IMDIV `#NUM!`, IMSUM / IMPRODUCT `#VALUE!`.
4. IMPRODUCT whose product overflows: `#VALUE!`.
5. A union given to IMSUM / IMPRODUCT: `#VALUE!` (removed from the union readers).

## Numeric differences

Checked against 50-digit mpmath; where the engine is closer to the true value it is kept and the case
listed in the PR as not a defect.

## Proof

- Census over every golden holding an IM function or COMPLEX: old vs new, newly matching and none lost.
- Old-vs-new differential of `parseComplex` over generated texts; every changed answer explained by rule 2.
  The generator and the property stay as a test.
