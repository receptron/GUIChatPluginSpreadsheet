# Data-description trial, step 4 (#1845)

`listDescriptions` from receptron/gui-chat-protocol#57 (Revision 25, §9 paragraph on `listDescriptions`, §8). It stays internal to the plugin; nothing calls it yet.

## Files

- `listDescriptions.ts`: `listDescriptions(files, dir, { cursor?, limit? })` returns `{ entries, next }`.
- `readVerified.ts`: `findDescription(files, path)` reads one description file when its id is not known yet, and never reads the data.
- `describeForModel.ts`: `cut` is exported so both cut strings to the same length.

## Decisions

- **Options are read once**, before anything is awaited, so a caller changing its object during the call cannot change the page.
- **`dir` is a workspace folder under the artifacts root**, the root itself included. Anything else is a `TypeError`. A folder that cannot be listed is an error naming it.
- **Which files count.** Names ending in the description suffix, each once, whose data path is a valid data path. A file that only shares the suffix (not naming the schema family) is passed over, as `readVerified` treats it.
- **Entries.** `{ ref, title?, format, state: "unchecked" }`. A restricted description gives `{ ref, state }` only. A description that cannot be used (unreadable, too large, not JSON, invalid) gives `{ path, state: "unusable" }`, so the user can still see it is there.
- **Paging.** Data paths are sorted by code unit. `cursor` is the `next` of the page before, and a page holds the paths after it. A page looks at `limit` paths at a time (default and maximum are constants), and looks on while it has found no entry, so a page is empty only at the end of the folder. It keeps the most leading entries for which the whole page, written as JSON with its `next`, fits the page budget. Only a page of exactly one entry may be longer, so paging always moves on. `next` is the path of the last entry given, never a path that was passed over, or null when nothing comes after it.
- **Bounded text.** Titles and formats are cut as in `describeForModel`; the budget bounds a page.

## Tests

`tests/core/test_listDescriptions.ts`: entries for a description, a restricted one and broken ones; files passed over; cutting; paging over a folder split by the budget; generated folders and limits page to exactly the listed paths, each once and in order; an entry over the budget alone; names that are not data paths and repeated names; argument checks; the root folder. Each rule was broken on purpose and a test failed, except the id check in `findDescription`, whose removal leaves the result the same (it narrows the type).
