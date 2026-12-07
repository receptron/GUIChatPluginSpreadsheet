# fix: complex modulus limits and the IM* trigonometric limit (#863, part of #680)

## Goal

Match Excel where IMLN, IMLOG10, IMLOG2, IMSQRT and IMPOWER refuse a squared modulus that overflows
or vanishes, and where the IM* trigonometric functions refuse a circular part at or past 2^27.

## Rules (from the Mac 365 goldens, formulon `complex.golden.json`)

1. |z|² is x·x + y·y, each square flushed to 0 when subnormal (`subnormalFlush.ts`, as Excel's
   multiply). An infinite sum is #NUM!.
2. IMLN and IMPOWER take a pure part's modulus as that part's size; IMSQRT always forms the sum.
3. A zero modulus: IMLN #NUM!, IMSQRT 0, IMPOWER 0 for a positive exponent and #NUM! otherwise.
4. The polar products |z|ⁿ·cos nθ and |z|ⁿ·sin nθ flush a subnormal result to 0.
5. sin and cos of the circular part (x for IMSIN, IMCOS, IMTAN, IMCOT, IMSEC, IMCSC; y for IMSINH,
   IMCOSH, IMSECH, IMCSCH, IMEXP) are taken only below `CIRCULAR_ARGUMENT_LIMIT` (2^27, shared with
   SIN/COS). Answers settled without them stay: IMTAN/IMCOT past cosh's range (±i), and the
   reciprocals whose denominator is past the largest number.

## Design

- A pure file `src/engine/functions/complexModulus.ts`: the flushed square sum, the two modulus
  readings (with and without the pure-part shortcut), and the limit check on the circular part.
- `complex-math.ts`: `log`, `power`, `squareRoot` go through it; the scaled forms that avoided the
  overflow are removed, since Excel refuses there. The trig functions return null past the limit.

## Proof

- census2 old vs new over complex / engineering / engineering_special goldens (Mac en-US, Mac ja-JP,
  Win ja-JP) and IronCalc's COMPLEXs sheets: list newly matching and newly failing.
- Old/new differential over generated complex inputs: every binary exponent for each part, both
  signs, near the thresholds (2^±511, 2^±512, 2^27), pure real and pure imaginary; every changed
  answer explained by a rule above.
- A permanent test with the generator and the property (each rule checked against an independent
  statement of it).

## Out of scope

Win-only last-digit splits (Mac ja-JP is followed); cases decided as not a defect on #680 (#712);
IMABS (no recording refuses it).
