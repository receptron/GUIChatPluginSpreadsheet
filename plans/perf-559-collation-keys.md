# perf: make each text's collation key once (#559)

## Problem

Every text comparison (exact-match lookups, MATCH, XLOOKUP, SORT, UNIQUE, COUNTIF's text
equality) builds the collation key of both texts: an NFD decomposition, a filter and a weight
per character. A lookup per row over a table of text compares the looked-up text with every row,
so the same keys are built again and again; the lookup benchmark spends a large share there.

## Change

- `src/engine/textCollation.ts`: `collationKey` remembers the key of each text, which depends on
  the text alone. The memory is bounded: the map is emptied when it holds
  `MAX_REMEMBERED_KEYS`. The keys are read-only now, since one key object is shared by every
  comparison of its text.

## Verification

- Differential, old `compareText` and `collationIdentity` (verbatim copy) against the cached
  ones, over generated texts (case, composed and decomposed accents, ignorable controls,
  superscripts, other scripts) drawn from a repeating pool so most comparisons hit the cache.
  The harness reports a planted cache keyed by a text prefix.
- Differential, whole `calculateWorkbook` results of the base tree against this tree over
  generated workbooks with text lookups, MATCH, XLOOKUP, SORT, UNIQUE and COUNTIF.
- Permanent test: texts sharing a stem, compared again and again, order as this runtime's
  `Intl.Collator("en")` does; it fails under the planted prefix-keyed cache.
- `yarn bench lookups 1000,2000 calculate` (from #565) on this branch and on its base.
