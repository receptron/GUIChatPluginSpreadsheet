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
- `describeForModel` keeps the most lines for which the text plus the marker naming the next line fits `maxChars`. The marker varies with where the cut is, so the longest such prefix is chosen, not the first one that fails.
- Every page repeats the status, the dataset lines and the reading's settings. With long values these can fill the budget before the first field, and then following the marker gave the same page forever. So a page that would show nothing past where it was asked to start is laid out again with less of that metadata, in steps. First, the status's paths and the member names are only counted, and the title, summary and notes are named on one `left out for room: …` line. Next, each reading's settings become `reading: left out for room`. The page takes the first layout that fits whole or goes on: one where the marker asks for something other than this request did. The other extensions beside a reading are listed like other lists, the first few and a count, so that line is bounded too. Every string is already cut. So at the tool's budget the most compact layout always has room for the status, one reading's heading, one field or exclusion and the marker, and following markers never repeats a page. A restricted description still shows only counts and structure.
- `needed` is the least budget at which some layout can be shown: whole, or its status with the marker for a cut before its first body line. Below it, `BudgetTooSmallError`.
- The parts after a reading are kept as one shared list of ids and a start index, and only the few the marker names are copied, so a view of many parts takes memory in line with its parts.

## Changes

- `src/core/dataDescription/describeForModel.ts`: each body line carries the request that continues before it. The view is built as a list of readings with their later parts. Offsets apply only to the first reading. Exclusions move after the fields with their own window. The marker is built from the continuation, and the cut chooses the longest prefix that fits. Repeated metadata is left out in steps when a page would otherwise not go on. Later parts are a shared id list with a start. New option `excludeOffset`. The `parts:` line now comes before the dataset-wide reading and, in a one-part view, names the next part.
- `src/core/dataTool.ts`: `show` takes `excludeOffset`, validated like `fieldOffset` (a whole number from 0), and passes it through. The request kinds are interfaces.
- `src/core/definition.ts`: the `show` schema and its description name `excludeOffset` and the continuation.
- `src/core/guidanceTopics.ts`: the `data` topic's sentence about `show` describes the marker and both offsets.

## Verification

- `tests/core/test_describeForModel.ts`: the marker names the exact next request for two parts at the tool's budget; offsets apply to the first reading only, with and without a dataset-wide reading; exclusions follow the fields and page by `excludeOffset`; later parts are listed and counted, and a one-part view names the next part. A seeded generated test follows the pages from the first. Its random cases vary the readings, fields, exclusions, states and budgets, and half of them carry heavy metadata at the tool's budget: long title, summary, notes, members, status paths, settings, field texts, part kinds and other extensions. It checks that every page fits, every reading is reached in order, every field and exclusion is shown once and in order, and `needed` is the least budget that works. A view of many parts names its later parts within a time limit that copying them for every part exceeds. The existing budget tests now accept a compacted page where the full one would not go on.
- `tests/core/test_dataTool.ts`: `excludeOffset` is parsed and refused like `fieldOffset`. A cut view's request, sent back as the next `show`, goes on from the first field, or the first exclusion, not shown, and the test checks which one. A description with heavy metadata and long field texts, shown through the tool at its budget, goes on with each page following the marker.
- Mutation check: breaking each rule fails a test. The rules broken were: the marker's offset or part, the per-reading offset, the exclusions' order or offset, the later-parts list, the next-part line, the longest-prefix choice, the tool passing `excludeOffset` on, the progress check, each compaction step, and the shared later-parts list.
