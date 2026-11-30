# feat: COMBINA and MULTINOMIAL (#341)

`functions/integer-math.ts` (pure):
- `combinationsWithRepetition`: COMBIN(n+k−1, k) of the truncated arguments; #NUM! for a negative
  or k past n (Microsoft's stated domain); choosing none is 1.
- `multinomial`: the product of COMBIN(running total + n, n), so it stays exact while it can;
  #NUM! for a negative or an answer past the largest double.

`functions/more-mathematical.ts` registers them; COMBINA joins the element-by-element list, as the
other one-value math functions did. Tests: `tests/engine/test_combinaMultinomial.ts`.
