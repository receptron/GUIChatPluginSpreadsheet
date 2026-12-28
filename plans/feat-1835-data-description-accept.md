# Data-description trial, step 2c-1 (#1835)

`readFiles` and `accept` from receptron/gui-chat-protocol#57, Revision 25 (§5 lines 71–74, §5 line 85). `accept` is the only writer that changes the snapshots, the membership, `format`, or what a part refers to. It builds on step 2b (#1833). Like the earlier steps it stays internal to the plugin; nothing calls it yet.

## Files

- `readFiles.ts`: `readFiles(files, ref, names)` reads the primary and the named members once each, and returns their bytes and snapshots. It throws `FilesUnavailableError` listing every file that is absent, too large to verify, or unreadable, and `TypeError` for a name that is not a canonical member name or is given twice.
- `acceptEdit.ts` (pure): `applyAccept(stored, rebuilt, derivedFrom, context, newInterpretation)`. It returns the accepted description, a refusal that needs a user decision, or a problem with the call.
- `accept.ts` runs these steps in order:
  1. Copies the arguments.
  2. Validates their shape.
  3. Requires `writeIf`.
  4. Reads with `readVerified`.
  5. Requires a usable description, then the same token. With `answer: true` it also requires `fresh`.
  6. Rereads the files the rebuilt reading lists, with `readFiles`, and requires them to equal `derivedFrom`.
  7. Applies the pure rule.
  8. Makes one conditional write.

  It returns the new token.
- `errors.ts` gains three errors:
  - `FilesUnavailableError`.
  - `FilesChangedError`: the files are not the ones the reading was derived from.
  - `AcceptRefusedError`: the call needs a user decision first.
- `table1.ts` names the properties it knows on a table, a field, a CSV dialect and an exclusion.

## Decisions

- **Split into 2c-1 and 2c-2.** This step is conservative wherever the spec leaves the caller a choice, and 2c-2 relaxes it:
  - **Confirmations: `accept` clears every `confirmed` list it writes.** That holds on the parts and on the dataset-wide table. Invariant 3 asks that only properties re-derived unchanged from the same cells stay confirmed. Clearing all of them satisfies "only". Keeping the ones that qualify is 2c-2.
  - **Losing unknown content is refused, with no `dropUnknown` yet.**
- **A structural answer is two writes.** `accept` never adds to `confirmed`. After a user's structural answer (the header is row 2), the caller accepts the rebuilt reading, then confirms the answered setting with `confirm` on the now fresh dataset. Each write is conditional. Between them the reading is accepted but not yet confirmed, which is true at that moment.
- **`answer: true` marks a structural answer (§5 line 72).** The dataset must then be `fresh` against the description the question was asked with, and `derivedFrom` must be the files it already lists. Recovery calls on stale data leave it out.
- **Checks in order: usable description, token, then the files.** An invalid description gives `InvalidDescriptionError`. A description too large to verify gives `DataChangedError`. A token mismatch gives `DescriptionConflictError`. Files that differ from `derivedFrom` give `FilesChangedError`, and files that cannot be read give `FilesUnavailableError`. Files over `VERIFY_MAX_BYTES` cannot be accepted (§5 line 71).
- **What `accept` writes.** It copies the stored description and replaces only what it owns:
  - `format`, and the snapshots from `derivedFrom`. A snapshot is replaced whole, because it describes other bytes.
  - `members`, from the rebuilt list. A member keeps the stored member's other properties when the names match.
  - `parts`, from the rebuilt list. A kept part (same id) keeps the stored part's other properties, extensions other than `table@1`, and annotations, unless the rebuilt part gives its own.
  - The dataset-wide `extensions`: the same merge.
  - `requires`.
  - A new `interpretation`, always.

  The `table@1` reading comes only from `rebuilt`. A stored reading is never carried onto new bytes.
- **Unknown content must not be lost (§5 line 85).** `accept` refuses with `AcceptRefusedError` in these cases:
  - A removed part carries anything it does not know: another extension, an annotation, a property, or unknown table content.
  - A removed member carries an unknown property.
  - On a kept part, or the dataset-wide table, an unknown property of the stored table or its CSV dialect is missing from the rebuilt one. The value must be equal.
  - The unknown properties of a stored field or exclusion appear together on no field or exclusion of the rebuilt table. Which field gets them is the caller's call; `accept` only refuses to lose them.
- **`inputs` (§5 line 74).** They are kept when the dataset is `fresh` and `derivedFrom` names the same files with the same snapshots. Otherwise `accept` is refused unless `detachInputs: true` is given, which removes them.
- **Refused before writing:**
  - an unknown extension in `requires`, stored or rebuilt, at the dataset or a part (§7);
  - a result whose `table@1` reading names cells not yet checked (`readsUncheckedCells`: any non-CSV reading, or one naming a sheet), until the workbook reader lands, since §7 has `accept` refuse a sheet the bytes lack;
  - a result that is not a valid description.

## Tests

`tests/core/test_dataDescriptionAccept.ts` covers:

- `readFiles`: what it returns, reading each file once, the refusals, and malformed names.
- Accepting a changed primary: new snapshots, a new interpretation, and `fresh` afterwards.
- A replaced member, with an added and a removed member.
- Kept parts and members keeping unknown content, and the merge order.
- Every refusal writing nothing:
  - an old token or a concurrent writer;
  - files changed since `derivedFrom`, or unavailable;
  - `answer` on stale data, or with other files;
  - inputs without `detachInputs`;
  - unknown `requires`;
  - unchecked cells;
  - lost unknown content;
  - invalid and oversized descriptions;
  - a read-only host.
- Confirmations cleared.
- Arguments copied before any await.
