# INTEGRATE, ROOT and DERIVATIVE on a LAMBDA (#1584)

Calculus on a function of one variable given as a LAMBDA (or the name of a one-argument function),
checked against scipy 1.18.1.

- `src/engine/functions/lambda-quadrature-math.ts` (pure): globally adaptive Gauss-Kronrod quadrature
  over the 7/15-point rule `quadrature.ts` already holds, with QUADPACK's error estimate for each piece.
  The piece with the largest error is halved until the total error is within max(tol, tol·|I|), as
  QAGS stops, or until the interval budget runs out (`#NUM!`). An infinite limit maps onto (0, 1] as
  QAGI does: x = a + (1 − t)/t; the whole line is split at 0 into two half-lines, so a divergent odd
  integrand is `#NUM!` rather than QAGI's folded f(x) + f(−x) = 0. lower > upper flips the sign;
  lower = upper is 0.
- `src/engine/functions/brent-math.ts` (pure): scipy's `brentq` (its C code, step for step: xtol
  2e-12, rtol 4ε, 100 iterations) and the secant method `newton` runs without a derivative (second
  point x0·(1 + 1e-4) ± 1e-4, tol 1.48e-8, 50 iterations). No sign change, or no convergence, is
  `#NUM!`.
- `src/engine/functions/richardson-math.ts` (pure): Ridders' Richardson extrapolation of central
  differences for the first and second derivative, starting from scipy's initial step 0.5; a step
  that leaves the function's domain at the start is shrunk until the function answers.
- `src/engine/functions/lambda-calculus.ts`: the handlers. The function is called with one value at
  a time through `tableCallee`; its error is the answer, a non-number `#VALUE!`. Every evaluation is
  told to a `WorkMeter` and counted against a budget, so a costly LAMBDA cannot hang a recalculation.

Tests: `tests/engine/test_lambdaCalculus.ts`, against `fixtures/lambda-calculus-reference.json` from
`tests/tools/generate_lambda_calculus_reference.py` (quad's abserr, brentq's xtol/rtol, derivative's
error), closed forms, the argument rules both ways, and generated properties with a printed seed.
