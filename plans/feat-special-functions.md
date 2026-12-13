# feat: special functions (#1600)

ZETA, DIGAMMA, POLYGAMMA, BETA, GAMMAINC, BETAINC, EXPINT, EI, LAMBERTW, LEGENDRE, ELLIPK, ELLIPE and HYP2F1,
as scipy.special defines them on the reals. None is an Excel or Google Sheets function, and none changes an
existing one (GAMMA, GAMMALN, BETA.DIST and GAMMA.DIST keep their numerics).

## Ground truth

`tests/tools/generate_special_functions_reference.py` (scipy 1.18.1, mpmath 1.3.0, a fixed seed) writes
`tests/engine/fixtures/special-functions-reference.json`. Each case is checked against mpmath at two
precisions, which must agree; where scipy is further from that value than a double's rounding, the fixture
holds mpmath's value and records scipy's beside it. Hurwitz zeta is summed in mpmath by Euler-Maclaurin,
as mpmath's own `zeta(s, q)` is unreliable at a large q.

## Design

- Numerics in pure files under `src/engine/functions/`: `gamma-real-math.ts` (Γ over the reals, B(a, b)
  as Cephes, its asymptotic series for far-apart shapes included), `zeta-math.ts` (Hurwitz by Euler-Maclaurin, Riemann with reflection, ψ, ψ⁽ⁿ⁾),
  `exponential-integral-math.ts`, `lambert-w-math.ts` (branch-point series, Halley), `legendre-elliptic-math.ts`
  (recurrence, AGM), `hyp2f1-math.ts` (every convergent transformation, the one with the least expected error taken; a gap c − a − b
  within a whisker of a whole number interpolated across nodes about it; the plain series tried out to |z| ≤ 0.999),
  `incomplete-gamma-beta-math.ts` (domain rules over the engine's existing incomplete gamma and beta).
- `special-math.ts` registers the functions; each is element-wise.
- NaN or ±∞ (scipy's nan and inf) is `#NUM!`.

## Decisions

- LEGENDRE with a fractional n is `#NUM!` (scipy evaluates a Legendre function there); a negative n is P₍₋ₙ₋₁₎.
- Hurwitz ZETA with s ≤ 1 is `#NUM!`, as scipy.
- LEGENDRE above degree 1,000,000 and a HYP2F1 needing more than 100,000 terms are `#NUM!`, where scipy
  would loop that many times: `tests/engine/test_finiteAnswer.ts` calls every function with 1E308.
- LAMBERTW at the double nearest −1/e is −1 (scipy answers nan); other branches than 0 and −1 are `#NUM!`.
- ELLIPK and ELLIPE take the parameter m = k², as scipy; the README says so.
- GAMMAINC and BETAINC are held to a looser tolerance than the rest, as they reuse the engine's incomplete
  gamma and beta unchanged.
- BETA with a far below zero reflects to B(1 − a − b, b)·sin π(a + b)/sin πa, and a negative b past Γ's
  range steps up to a positive one, so Γ's logs never cancel; there scipy loses digits and mpmath is the truth.
- HYP2F1 at a non-positive integer c follows scipy's conventions case by case (`src/engine/functions/hyp2f1-pole-c.ts`),
  except where scipy answers inf at a polynomial that sums to exactly 0: HYP2F1 answers 0 there.
- LAMBERTW refuses a branch other than 0 and −1 before anything else, the branch point included.
- ZETA and POLYGAMMA with q far below 0 split the sum at q's fraction into three Hurwitz zetas of positive q,
  where scipy sums a term per unit of q and takes seconds to minutes.
- SYSTEM_PROMPT is frozen: the guidance sentence goes to #1274.

## Tests

`tests/engine/test_specialFunctions.ts`: the fixture through formulas, the domains and errors both ways,
argument counts, spilling, and identities over generated arguments (seed printed, `SPECIAL_SEED` reruns it).
