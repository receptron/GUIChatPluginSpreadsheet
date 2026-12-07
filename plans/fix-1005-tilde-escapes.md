# Tilde escapes (#1005, part of #680)

Two readings of a wildcard pattern, each in one pure place (`wildcardTokens.ts`): a pattern in, its tokens
(a literal text, `*` or `?`) out.

- **search** (SEARCH, SEARCHB): `~` makes the next character literal, whatever it is; a `~` ending the pattern
  is nothing. Recorded: `SEARCH("~d","My dear")` is 4, `SEARCH("~","Hello")` is 1.
- **criteria** (COUNTIF and its family, the lookups that share the wildcard matcher): `~` escapes only `*` and
  `?`; any other `~` is itself. Recorded: `COUNTIF({"a~b";"ab";"~"},"~~")` is 0.

Callers: `textFold.ts` (`hasWildcard`, `unescapedPattern`, `patternSource`), `criteriaMatching.ts` (the
numeric criteria's written-text matcher), SEARCH in `functions/text.ts` (drops its `searchEscapes`
rewrite), `byteSearch.ts` (SEARCHB).

## Proof

- Census old vs new over every golden of the four targets: the six cases newly match; none lost.
- Differential over generated patterns and texts (letters, `~`, `*`, `?`, full-width forms) for COUNTIF,
  MATCH, SEARCH and SEARCHB: every changed answer has a `~` before a character other than `*`/`?`, or a
  trailing `~`.
- Permanent generated test with a printed seed against an independent reference matcher per reading.
