# feat: VALUECOUNTS, DESCRIBE and CORRMATRIX from pandas (#574)

Item 3 of the tracking issue #551: pandas' first look at a table, in one formula each.

- `VALUECOUNTS(values, [normalize])`: pandas `value_counts()` — distinct non-blank values with counts (or shares), most frequent first, ties by first appearance. Text grouped case-insensitively via `cellIdentity`, as UNIQUE.
- `DESCRIBE(range, [has_header])`: pandas `describe()` per column over its numbers (blanks, text and logicals skipped); quartiles via `percentileInclusive`, std via `sampleStdev`. A column without numbers is kept (count 0).
- `CORRMATRIX(range, [method], [has_header])`: pandas `corr()` with pairwise-complete rows (`numericPairs`), `"pearson"` (`correlation`) or `"spearman"` (`spearman`). Each pair computed once and mirrored, so the matrix is exactly symmetric.
- A reference's blank cells are read as empty text, never 0. An error anywhere in the table is the answer.

Files: `src/engine/functions/table-profile-math.ts` (pure rules), `table-profile.ts` (arguments, registration), `tests/engine/test_tableProfile.ts` (pandas answers with the command in the header, both directions, generated properties), README Statistical section.
