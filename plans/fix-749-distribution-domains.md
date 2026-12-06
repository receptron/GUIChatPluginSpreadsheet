# fix: distribution domain limits follow Excel (#749, part of #680)

## Goal

The census of #680 (row 5) lists recorded Excel answers where a distribution function refuses an argument the engine accepts, accepts one the engine refuses, or answers a boundary with a different value. Follow Excel's domain in each case, and keep each function's domain in one small pure table instead of `if`s spread through the handlers.

## Rules (from the recorded cases)

- BINOM.INV / CRITBINOM: probability and alpha strictly inside 0..1.
- NEGBINOM.DIST: probability strictly inside 0..1.
- HYPGEOM.DIST: any count at or past the int32 limit is `#NUM!`; a count above the sample size has mass 0 and cumulative 1. The other refusals stay.
- POISSON.DIST: a negative count is refused before it is truncated.
- GAMMA.DIST: the density at x = 0 is refused for alpha up to 1 (alpha 1 newly).
- WEIBULL.DIST: the density at x = 0 with alpha 1 is 0.
- WEIBULL.DIST, EXPON.DIST, GAMMA.DIST: a scaled argument ((x/beta)^alpha, lambda·x, x/beta) that overflows is `#NUM!`.
- BETA.INV: p = 1 is refused.
- T.INV.2T / TINV: p between 1 and 2 answers the negated quantile of 1 − p/2; 2 and above stay refused.
- T.DIST: the density with degrees of freedom truncating to 0 is `#DIV/0!`.
- CHISQ.TEST: only a negative statistic is refused; a negative expected count alone is not.
- PROB: a lower bound above the upper answers 0; no numeric pairs is `#DIV/0!`.

## Approach

- `src/engine/functions/distribution-domains.ts`: one pure function per distribution, on the raw numbers, answering what Excel gives before any numerics (an error, or a boundary value) or `undefined` to compute. The handlers consult it first.
- T.DIST and T.INV.2T are in the table too. PROB and CHISQ.TEST decide from their tables, not from a few numbers, so their rule stays in their math functions (`probability`, `chiSquareTest`).
- Not recorded, chosen: CHISQ.TEST with a negative expected count beside an expected 0 now answers `#DIV/0!` (the sum divides by 0) where it answered `#NUM!`; T.DIST's density with degrees of freedom in (-1, 1) is `#DIV/0!`, since Excel truncates them to 0 first; HYPGEOM.DIST with a count above the successes but not above the sample stays `#NUM!`.

## Left out

- Last digits of BETA.INV near p = 1 and F.DIST's density with a huge second degree of freedom: a separate PR, measured against mpmath.
- `BINOM.DIST` with 1e30 trials (no recorded case bounds the limit), `PERMUTATIONA` (combinatorics row), arguments written empty (#645).

## Verification

- Census over every golden file, old vs new: cases newly matching, none stopped matching.
- Old vs new differential over generated arguments for every touched function; each changed answer explained by one rule above. The generator and the property kept as a permanent test.
