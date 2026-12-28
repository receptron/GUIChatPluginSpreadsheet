# Data-description trial, step 2a (#1830)

The write path of receptron/gui-chat-protocol#57, Revision 25 (§3 importing, §5 updates), after step 1 (#1827). Still internal to the plugin and not exported; nothing in the plugin calls it yet.

## Files

- `errors.ts`: the errors the writers throw. `WriteConflictError` is the one a host's `writeIf` throws. The writers throw `DescriptionsReadOnlyError`, `DescriptionConflictError`, `IncompleteImportError` and `InvalidDescriptionError`.
- `writeIf.ts`: the write capability.
  - `DescriptionFiles = FileOps & { writeIf? }`. It lives here until `writeIf` is in the protocol's `FileOps`.
  - `requireWriteIf(files)`, which throws `DescriptionsReadOnly` when there is no `writeIf`.
  - `serializeDescription`.
- `importNames.ts` (pure): the names `importData` tries.
  - A reserved `.gcmeta.json` name gets `.data` appended.
  - Then the candidates are `name`, `stem (2).ext`, `stem (3).ext`, … up to a named limit.
- `importData.ts`: `importData(files, dir, name, bytes, draft)`.
  - The draft has no `schema`, `id`, `describes` or `interpretation`; `importData` fills them in. The description is validated before anything is written.
  - For each candidate whose primary and description are both free, it creates the primary with `writeIf(…, "absent")`. If the primary create loses a race, it moves to the next name.
  - It then creates the description the same way. If that fails, the primary is kept and `IncompleteImport` names it.
  - It returns `{ ref, token }` only after both writes succeed.
- `descriptionEdit.ts` (pure): `applyEdit(description, edit)`. Only `title`, `summary`, `access`, `annotations` and `notes` can be edited, and kept objects keep what the edit does not name.
  - `title` and `summary`: a value replaces the field, `null` removes it.
  - `access`: merged, so unknown access properties stay.
  - `annotations`: per extension id. A value replaces that id, `null` removes it, and other ids stay.
  - `addNotes`: appended to the stored notes.
  - Everything else, unknown properties included, is copied as it is.
- `updateDescription.ts`: `updateDescription(files, ref, token, edit)`. It reads only the description (`readDescription`), requires the same token and a valid description, then writes with `writeIf` expecting that token. It returns the new token.
- `readVerified.ts` gains `readDescription(files, ref)`. It loads and classifies the description the way `readVerified` does, without reading the data files.

## Decisions

- **Step 2 is split.** `confirm` is 2b, and `accept` with `readFiles` is 2c. `accept` alone carries part correspondence, `dropUnknown` and `detachInputs`.
- **Single-file imports in v1.** A draft with `members` is refused, because the same call would not write the member files. Multi-file import comes with the structure/genome trial.
- **`updateDescription` does not require `fresh`.** It changes nothing about how values are read, and `interpretation` is never changed.
- **Inputs are copied before the first await.** `importData` copies the bytes and the draft, and `updateDescription` the edit. What is saved is what was submitted, whatever the caller does afterwards.
- **A write never makes a description unreadable.** Descriptions are written as compact JSON, and one whose stored form would exceed `VERIFY_MAX_BYTES` is refused with `RangeError` before anything is written.
- **The reserved suffix is matched under the normalisations file systems apply** (`isReservedName`): NFKC and either full case mapping. On such a host, a name like `x.GCMETA.JSON` is the description's file. Import names, ref paths and member names all use the check.
- **A canonical name and its description stay a pair** on a host that applies NFKC, either case mapping, and drops trailing dots and white space: a segment whose NFKC form ends in a dot or white space is not canonical. Otherwise `x.` (or `x．`) would be `x` while its description `x..gcmeta.json` would not be `x.gcmeta.json`, and an import could revive a leftover description. A test checks the pairing over generated names. Host normalisation beyond these is the spec gap raised on #57.
- **A host normalising beyond that is a spec gap.** §2 lets a host resolve aliases to one identity, but it does not say the host must keep a primary name from resolving to a description name. That is raised on receptron/gui-chat-protocol#57 for the protocol to state.
- **Signed zero is kept.** `serializeDescription` writes `-0` as `-0`, so numbers stay exact as IEEE doubles (§5).
- **Errors other than a lost race** propagate, from `exists` or from the primary's `writeIf`. Importing cannot decide safely without them. After the primary is written, any failure of the description write is `IncompleteImport`.

## Tests

`tests/core/test_dataDescriptionWrite.ts` uses an in-memory host whose `writeIf` compares and sets with no await in between. It covers the trial invariants 1, 4 and 6:

- two writers holding one token: one wins and the other gets `DescriptionConflict`;
- a late edit with an old token is refused;
- the same name imported twice gives two datasets;
- a description left behind by a deleted file is never adopted;
- a lost race on the primary moves to the next name, and a lost race on the description is `IncompleteImport`;
- without `writeIf`, `DescriptionsReadOnly` is thrown and nothing is written;
- unknown properties survive an edit;
- the pure name and edit rules, in both directions.
