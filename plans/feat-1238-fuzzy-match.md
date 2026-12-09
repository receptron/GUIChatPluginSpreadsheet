# feat: FUZZYSCORE and FUZZYLOOKUP, fuzzy text matching (#1238)

Part of #1114. Excel has the Fuzzy Lookup add-in and Power Query's fuzzy merge, no worksheet function; pandas users reach for rapidfuzz.

- `FUZZYSCORE(text1, text2, [method], [match_case])`: how alike two texts are, 0 to 1. Elementwise, so `FUZZYSCORE(A2:A100, "Acme")` spills a score per cell.
- `FUZZYLOOKUP(lookup_value, lookup_array, [return_array], [threshold], [method], [match_case])`: the return_array cell beside the lookup_array text that scores highest, the first of equals, if it reaches the threshold; else `#N/A`. rapidfuzz `process.extractOne(score_cutoff=threshold)`. Several lookup values spill one answer each.

Measures (method), as rapidfuzz computes them:
- `"levenshtein"` (default): normalized Levenshtein similarity, 1 - distance / the longer length (`rapidfuzz.distance.Levenshtein.normalized_similarity`).
- `"jaro-winkler"`: Jaro-Winkler, prefix weight 0.1 over at most 4 characters, added when Jaro is above 0.7 (`rapidfuzz.distance.JaroWinkler.similarity`).

Rules:
- Texts compare by Unicode code points, so Japanese and characters outside the BMP count once each. Case is ignored (both lower-cased) unless match_case is TRUE, as Excel's lookups ignore case.
- Numbers and logicals compare as their text. In lookup_array a blank, empty text or an error takes no part.
- threshold defaults to 0.8 (Power Query's fuzzy merge default); outside 0 to 1 is `#NUM!`. An unknown method is `#VALUE!`. lookup_array (and return_array, of the same length) is one row or column, else `#VALUE!`.
- Work is bounded: one comparison, or one lookup value over its candidates, may weigh up to a fixed number of character pairs (length × length summed); past it the answer is `#NUM!`. For Levenshtein, a candidate whose length alone keeps it below the threshold is skipped before it is weighed.

Decisions (the recommended option, recorded on #680):
- Default method Levenshtein, default threshold 0.8, case ignored by default.
- No Unicode normalization (NFKC) or trimming: `TRIM`/`LOWER`/`ASC` can be applied first; the measures stay those of rapidfuzz.

Names: `FUZZYSCORE` and `FUZZYLOOKUP` are neither Excel nor Google Sheets functions (checked against the Excel 365 catalog in `src/vue/excelFunctionNames.ts` and Google's function list).

Files: `src/engine/functions/fuzzy-text-math.ts` (pure), `fuzzy-text.ts` (arguments, registration), `index.ts` import, `elementwiseFunctions.ts` (FUZZYSCORE in the list), `tests/tools/generate_fuzzy_reference.py` + fixture (rapidfuzz answers), `tests/engine/test_fuzzyTextReference.ts`, `tests/engine/test_fuzzyText.ts`, README, SYSTEM_PROMPT and its guard list.
