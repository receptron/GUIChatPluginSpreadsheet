# feat: COMBINA and MULTINOMIAL (#341)

`functions/integer-math.ts` (pure):
- `combinationsWithRepetition`: COMBIN(n+k−1, k) of the truncated arguments; #NUM! for a negative
  or k past n (Microsoft's stated domain); choosing none is 1.
- `multinomial`: the product of COMBIN(running total + n, n); #NUM! for a negative or an answer
  past the largest double.
- `exactCombinations`: COMBIN counted exactly in BigInt and rounded once to a double, so a whole
  answer below 2^53 is exact. The floating running quotient COMBIN used lost the last digit
  (COMBIN(56,27)) and overflowed early (COMBIN(1029,514)); COMBIN, COMBINA and MULTINOMIAL share it.

`functions/more-mathematical.ts` registers them; COMBINA joins the element-by-element list, as the
other one-value math functions did. Tests: `tests/engine/test_combinaMultinomial.ts`.
