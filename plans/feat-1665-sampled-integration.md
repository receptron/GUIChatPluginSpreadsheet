# feat: SIMPSON, CUMTRAPZ and INTEGRATE2 (#1665)

Part of #1675.

## Goal

Integration over sampled data and over a two-variable function, matching scipy.integrate 1.18.1:

- `SIMPSON(y, [x])` — `scipy.integrate.simpson(y, x=x)`, with the 1.11+ rule for an even number of
  points (Simpson over all but the last interval, Cartwright's correction for that one).
- `CUMTRAPZ(y, [x])` — `scipy.integrate.cumulative_trapezoid(y, x=x, initial=0)`, spilled along the series.
- `INTEGRATE2(lambda, a, b, g, h, [tolerance], [part])` — `scipy.integrate.dblquad`: ∫ₐᵇ ∫_g(x)^h(x) f dy dx.

## Reuse

- Series and positions are read by `samplesArg` in `calculus.ts`, as TRAPEZOID and GRADIENT read them;
  CUMTRAPZ spills with `alongSeries`.
- INTEGRATE2 nests the existing adaptive quadrature `integrateFunction` (`lambda-quadrature-math.ts`),
  reads its LAMBDA with `tableCallee`, and shares INTEGRATE's limit, tolerance and part readers
  (`lambda-calculus.ts`).

## Files

- `src/engine/functions/sampled-integration-math.ts` — `simpsonArea`, `cumulativeTrapezoid` (pure).
- `src/engine/functions/double-quadrature-math.ts` — `integrateDouble` (pure; f and limits injected).
- `calculus.ts`, `lambda-calculus.ts` — registration.
- `tests/tools/generate_sampled_integration_reference.py` → `tests/engine/fixtures/sampled-integration-reference.json`.
- `tests/engine/test_sampledIntegration.ts` — fixture, argument cases both ways, seeded properties
  (`SAMPLED_INTEGRATION_SEED`).

## Decisions

- The LAMBDA takes (x, y) in that order, the order the integral is written in; scipy's dblquad calls its
  function as f(y, x), and the generator converts.
- Inner limits are numbers, "inf"/"-inf", or one-parameter LAMBDAs of x.
- One point: SIMPSON is 0 (scipy) and CUMTRAPZ spills {0}. Positions of another length are `#N/A`; a
  blank or text point `#VALUE!`, as TRAPEZOID.
- Repeated positions follow scipy (its divisions by a zero step answer 0).
- INTEGRATE2's error estimate is the largest any quadrature estimated (nquad). A quadrature that does
  not settle, or more evaluations of f than a named cap, is `#NUM!`; the first error f or a limit
  answers is the answer.
- The reference is held to scipy's own error estimate (with a 1e-12 relative floor) for INTEGRATE2, and
  to 1e-12 of the samples' size for SIMPSON and CUMTRAPZ.
