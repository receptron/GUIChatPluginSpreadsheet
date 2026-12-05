# perf: answer exact-match lookups over stored values from an index (#559, hot path 3)

## Problem

Every exact-match VLOOKUP, HLOOKUP, MATCH, XMATCH and XLOOKUP reads and scans its whole range,
so a sheet of lookups into a table grows with the square of its rows. Profiling `yarn bench lookups`
shows the time going to reading each cell, not to comparing them.

## Design

- Index a range only when every cell in it is a stored text or number: present, not blank, not a
  formula (nor a bare `=…` text), inside the calculated grid. Then nothing in one calculation can
  change what the range holds, so the index cannot go stale.
- Also require that no spill candidate at or above-left of the range's far corner is still
  unevaluated. With none pending, the scan's `ensureSpillsReaching` would do nothing, so skipping
  the read is the same. A non-blank stored cell is never a spill target.
- The index lives on the sheet's range readers for one calculation, keyed by the range text.
  Nothing else holds it.
- `exactMatchIndex` (pure) answers what `isSameLookupValue` answers: texts by collation identity
  (case ignored, accents counted), numbers by value, and texts and numbers across each other as
  JavaScript's loose `==` finds them (`"10"` = 10, `""` = 0). It finds the first match or, for a
  search from the end, the last.
- It refuses (returns `undefined`, so the caller scans) a wildcard text, a logical value or an error.
  Approximate and wildcard match modes never ask it.
- A range holding any formula, blank, logical value or error keeps today's scan.

## Out of scope

- COUNTIF / SUMIFS: their criteria semantics differ (operators, wildcards, type rules), so they are
  left to a separate change.
- Ranges holding formulas: still scanned, still quadratic. Measured, reported on #559, not extended.

## Verification

- Differential: the old engine copied beside the new one, compared over generated workbooks
  (duplicates, mixed types, case and accents, wildcards, errors, blanks, formulas, spills into the
  range, loops through it, every match and search mode). Whole results compared per seed.
- Mutations of the index and of each eligibility guard, each caught by the differential (two guards
  that cover each other are caught only together).
- Permanent: `tests/engine/test_exactMatchIndex.ts` — a seeded property of the index against the
  scan's rule, both directions, plus workbook examples (duplicates first and last, loose matching,
  a range filled by a spill).
- `yarn bench lookups 500,1000 calculate` against the base under the same load (`uptime`).
