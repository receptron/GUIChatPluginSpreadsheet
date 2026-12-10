# fix: cut only the edit problems a refusal lists (#1428)

## Problem

The wide workflow fails on every push to main since #1288 (merge 233c5a62): the macOS cells run
`tests/core/test_editProblems.ts` out of heap in `String.prototype.match` inside `Array.map`.

#1288 changed `editProblemsText` from "take the first `EDIT_PROBLEMS_LISTED` problems, then cut each"
to "cut every problem, then take the first". `cutText` counts characters with a regex `match` over the
whole text, which flattens the text. The test "stays bounded however many and however long the problems
are" passes many long texts built with `repeat`, which V8 keeps unflattened and cheap; cutting all of them
flattens every one. The macOS runners have the smallest heap limit of the matrix, so only they crash; the
others pass with the same peak.

## Fix

`listedFew.ts` gains `listedFewShown(items, show, …)`, which applies `show` only to the items it lists.
`listedFew` keeps its own body; the two share only how the rest is counted. `editProblemsText` cuts through `show`, so it again
reads only the problems it names, as it did before #1288.

## Left out

Other notes that map `cutText` over a list before `listedFew` (import, audit, pivot notes) quote names
read from the workbook, which are already in memory whole; their work is linear in what they were given.
They are not on this failing path and are left as they are.

## Tests

`tests/core/test_editProblems.ts`: a problem list that throws when an item past the listed bound is
read; it fails with the change reverted on every platform, not only where the heap is small.
`tests/core/test_listedFew.ts`: `listedFewShown` shows only the listed items, and `listedFew` gives
what it gave before over generated inputs.

## Verification

Peak memory of the test file under the macOS heap limit, before and after; the wide workflow run on the
branch with `workflow_dispatch`, then the next run on main.
