# fix: SEARCH wildcards and FIND/SEARCH start_num (#306)

`locateSubstring` (functions/text.ts):
- SEARCH matches with the wildcard reading COUNTIF already uses (`criteriaRegexSource`, now exported
  from registry.ts), case-insensitively, `?` matching a line break too.
- FIND stays literal and case-sensitive.
- start_num below 1, or past the end of a non-empty text, is #VALUE!. It is truncated.

Verification: a differential of FIND/SEARCH against main over generated text, find text and start
positions. Every change is a start outside the text, or a wildcard in SEARCH.
`tests/engine/test_findSearch.ts`.
