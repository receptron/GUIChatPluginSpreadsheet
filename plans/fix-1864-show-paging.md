# data.show: paging across parts, and where a cut view resumes (#1864)

## Why

`data.show` paged a description with one `fieldOffset` for every reading in the view. A cut view did not say where to resume (the `fields a-b of n` heading names the window asked for, not what was shown). One offset for several readings skipped the first fields of later parts. Parts after a cut were never named. Exclusions came before the fields, so a long list could fill the budget and hide every field, and nothing paged them.

## Decision

The owner decided on #1864:

- Where a view is cut, the stop marker names the next request in full: `[stopped: more not shown; to go on, ask for {"part":"…","fieldOffset":n,"excludeOffset":m}; later parts (k): "…", "…", "…", +j more]`. The values are exact, so the model copies them.
- `fieldOffset` stays per reading: it, and the new `excludeOffset`, apply to the first reading the view shows. That is the part asked for or, without `part`, the dataset-wide reading when there is one, else the first part. Readings after it start from their first field and exclusion. So the old request shapes stay valid, and a one-part dataset pages as before.
- The dataset-wide reading has no part id, so a cut inside it is continued by a request without `part`. That view shows the dataset-wide reading from the offsets, then every part from its start.
- Exclusions follow the fields, under an `exclusions a-b of n` heading, and are paged by `excludeOffset`.
- The marker lists the ids of the parts after the reading it continues: the first few, then a count of the rest. So that no part is left unreachable when that list is cut short, a view of one part names the part after it on its `parts:` line (`parts: n, next after this one: <id>`). Following the markers, and that line when a part view is not cut, visits every reading.
- `describeForModel` keeps the most lines for which the text plus the marker naming the next line fits `maxChars`. The marker varies with where the cut is, so the longest such prefix is chosen, not the first one that fails. `needed` stays the least budget that works: the whole view, or the status plus the marker for a cut before the first body line.

## Changes

- `src/core/dataDescription/describeForModel.ts`: each body line carries the request that continues before it. The view is built as a list of readings with their later parts. Offsets apply only to the first reading. Exclusions move after the fields with their own window. The marker is built from the continuation, and the cut chooses the longest prefix that fits. New option `excludeOffset`. The `parts:` line now comes before the dataset-wide reading and, in a one-part view, names the next part.
- `src/core/dataTool.ts`: `show` takes `excludeOffset`, validated like `fieldOffset` (a whole number from 0), and passes it through.
- `src/core/definition.ts`: the `show` schema and its description name `excludeOffset` and the continuation.
- `src/core/guidanceTopics.ts`: the `data` topic's sentence about `show` describes the marker and both offsets.

## Verification

- `tests/core/test_describeForModel.ts`: the marker names the exact next request for two parts at the tool's budget; offsets apply to the first reading only, with and without a dataset-wide reading; exclusions follow the fields and page by `excludeOffset`; later parts are listed and counted, and a one-part view names the next part. A seeded generated test over random readings, fields, exclusions and budgets follows the pages from the first and checks that every field and exclusion of every reading is shown exactly once, that every page fits, and that `needed` is a budget that works. The existing budget tests now check the variable marker.
- `tests/core/test_dataTool.ts`: `excludeOffset` is parsed and refused like `fieldOffset`. A cut view's request, sent back as the next `show`, goes on from the first field, or the first exclusion, not shown.
- Mutation check: breaking each rule fails a test. The rules broken were: the marker's offset or part, the per-reading offset, the exclusions' order or offset, the later-parts list, the next-part line, the longest-prefix choice, and the tool passing `excludeOffset` on.
