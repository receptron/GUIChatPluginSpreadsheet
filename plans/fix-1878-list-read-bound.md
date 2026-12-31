# listDescriptions: bound the description files one page reads (#1878)

## Why

To build a page, `listDescriptions` read windows of `limit` descriptions until one held an entry. A folder of many
files that give no entry (files only sharing the suffix, other schemas) was read to its end in one call. Left from
the review of #1846 (listed on #1832).

## Decision

A page reads at most `MAX_READS_PER_PAGE` description files (the owner's choice). When they run out with no entry
found, the page is empty and `next` is the last path read. The listing's promise becomes: a page is empty only at the
end of the folder, or with a `next` to go on from. The tool already tells the model that a non-null `next` is the
cursor of the next page.

## Changes

- `src/core/dataDescription/listDescriptions.ts`: `entriesFrom` clips its windows at the bound and returns where its
  reads stopped; `listDescriptions` returns that as `next` with no entries.
- `tests/core/test_listDescriptions.ts`: a folder with more files giving no entry than two pages read, then one
  description: each call reads at most the bound, the pages before the last are empty with a `next`, and paging
  reaches the description.

## Verification

- The list and tool tests pass; mutations removing the bound, or raising it by one, fail the new test.
