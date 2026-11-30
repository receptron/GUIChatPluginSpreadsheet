# feat: GAMMA, PERMUTATIONA, BINOM.DIST.RANGE (#335)

`functions/gamma-range-math.ts` (pure):
- `gammaOf`: (n−1)! exactly for a whole n up to 171, exp(logGamma) above 0, reflection below;
  #NUM! at 0, the negative integers and past the largest value.
- `permutationsWithRepetition`: number^chosen, truncated; #NUM! for a negative.
- `binomialRange`: the sum of binomialPmf from s to s2; #NUM! outside the domain.

`functions/gamma-range.ts` registers the three. Tests: `tests/engine/test_gammaRange.ts`, Microsoft's
examples and generated identities.
