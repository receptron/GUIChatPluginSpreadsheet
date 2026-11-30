# feat: compatibility statistical functions (#326)

- `aliases.ts`: NORMDIST, NORMINV, NORMSINV, TINV, CONFIDENCE and COVAR are their replacements under
  a second name.
- `compat-statistics-math.ts` (pure): `withFlag` writes a cumulative flag into the arguments;
  `tdistFunctionFor` chooses TDIST's tail (1 or 2, truncated).
- `compat-statistics.ts`: NORMSDIST, LOGNORMDIST, BETADIST (cumulative TRUE), NEGBINOMDIST,
  HYPGEOMDIST (cumulative FALSE) hand their arguments with the flag to the replacement; TDIST is
  #NUM! for x below 0 or tails other than 1 or 2.

Tests: `tests/engine/test_compatStatistics.ts`, Microsoft's examples and a generated comparison with
the replacements.
