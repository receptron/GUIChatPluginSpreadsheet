# listDescriptions: bound the description files one page reads (#1878)

## Why

To build a page, `listDescriptions` read windows of `limit` descriptions until one held an entry. A folder of many
files that give no entry (files only sharing the suffix, other schemas) was read to its end in one call. Left from
the review of #1846 (listed on #1832).

## Decision

A page reads at most `MAX_READS_PER_PAGE` description files (the owner's choice). When they run out with no entry
found, the page is empty and `next` is the latest path read that keeps the page within its budget (the last read
only when none does); a path before the last is read again, never passed over. The listing's promise becomes: a page is empty only at the
end of the folder, or with a `next` to go on from. The tool already tells the model that a non-null `next` is the
cursor of the next page.

## Changes

- `src/core/dataDescription/listDescriptions.ts`: `entriesFrom` clips its windows at the bound and returns how many
  paths it read; `continuationPage` picks `next` among them.
- `tests/core/test_listDescriptions.ts`: a folder with more files giving no entry than two pages read, then one
  description, at a limit the bound is not a multiple of: each call reads at most the bound, and the pages and their
  `next` are exactly as expected. A path too long for the budget at the bound: the empty page goes on from the path
  before it and stays within the budget.

## Verification

- The list and tool tests pass. Mutations removing the bound, dropping the window clipping, taking the last read path
  whatever its length, or the one before it, each fail a new test.
