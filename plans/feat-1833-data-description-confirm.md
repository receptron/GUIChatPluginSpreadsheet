# Data-description trial, step 2b (#1833)

`confirm` from receptron/gui-chat-protocol#57, Revision 25 (§5). It records the user's answers about the existing reading. It builds on step 2a (#1830). It is still internal to the plugin and not exported, and nothing in the plugin calls it yet.

## Files

- `confirmEdit.ts` (pure):
  - `ConfirmChange` = `{ parts: PartAnswer[] }`. A `PartAnswer` names a part id and carries `settings`, the settings confirmed as they are, `set.missingValues` (new missing-value texts; `null` removes them), and `fields`, the answers about fields.
  - A `FieldAnswer` names a column and carries `set` (new `role`, `type` or `unit`; `null` removes `type` or `unit`) and `confirm` (properties confirmed as they are).
  - `changeProblem(change)` says what is wrong with a malformed answer.
  - `applyConfirm(description, change, newInterpretation)` returns the answered description and whether the reading changed. `newInterpretation` is injected, so the rule is testable without randomness.
- `confirm.ts` does the following, in order:
  1. Copies the answer.
  2. Validates it.
  3. Requires `writeIf`.
  4. Reads with `readVerified`.
  5. Requires a valid description, then the same token, then `fresh`.
  6. Applies the answer.
  7. Writes with `writeIf`, expecting the token.

  It returns the new token and `readingChanged`.
- `readVerified.ts`: a reading of unchecked cells is at best unverified, locally and as an input (see Decisions); `table1.ts` gains `readsUncheckedCells`.
- `errors.ts` gains `DataChangedError`, which carries the `readVerified` result.
- `writeIf.ts` gains `replaceDescription`, the conditional write that maps `WriteConflict` to `DescriptionConflict`. `updateDescription` now uses it too.

## Decisions

- **A field's `role`, `type` and `unit`, and a part's `missingValues`, can be set.** §5 names unit and role corrections. Type, and the texts that mean "no value", are read off the same cells, so they are answers about the reading too. §5 does not list `missingValues` among what only `accept` changes. Field `header` and `description` text stay as they are, because they sit inside the extension and are not answers about the reading.
- **The other part settings are only confirmed.** These are `sheet`, `range`, `headerRows`, `csv` and `exclude`. Changing `sheet`, `range`, `headerRows` or `csv` changes which cells are read, and §5 gives that to `accept` (2c). `exclude` goes to `accept` too: its ranges choose which cells take part, and `accept` is where a reading is checked against the bytes.
- **Every answered property is added to `confirmed`**, whether it was set or confirmed as it is. Each name is added once, in the order given, after the ones already there.
- **`interpretation` is new only when a value changes.** Setting a value equal to the stored one is a confirmation. That way confirming as it is leaves derived data fresh (trial invariant 3).
- **Checks in order: valid description, token, `fresh`.** A late answer is a conflict even on data that has since changed, because the question it answers is gone either way. Every state other than `fresh` is `DataChanged`, `unverified` included. That holds for a description too large to verify, which is `unverified` rather than invalid, so the caller gets the verification result to recover from.
- **A table reading on a file other than CSV or TSV is unverified until its cells are checked.** §7 says a description is invalid if it names a sheet that the matching bytes lack. Checking that needs the workbook reader, which has been deferred since step 1. Until it lands, `readsUncheckedCells` flags any `table@1` reading, on a part or dataset-wide, on a file other than CSV or TSV. The test is "not CSV", not a list of workbook types, so an Excel template, or a reading that names no sheet at all, is caught too. A CSV or TSV reading that names a sheet is caught as well, since a CSV has no sheet. It is unverified, not invalid, because step 1's validity rules allow `sheet` there. For such a reading, `readVerified` turns a matching primary into unverifiable, after the file checks. It turns a fresh direct input into unverified. A change found anyway stays a change: changed or missing bytes, a changed member, or a new interpretation of an input. The bytes read are still returned. A workbook with no table reading has nothing unchecked, so its bytes verify it. Step 1's validity rules are unchanged; it still accepts a table reading on a media type it does not know. So `confirm` refuses such a reading with `DataChanged`, and any reading made from one. This changes `readVerified` from step 1, which nothing in the plugin calls yet.
- **Unknown extensions in `requires` are refused** at the dataset or the part (§7 must-not-edit). So is a part without `table@1`.
- **No guessing.** Answering a part or column the reading lacks, a column held by more than one field, or the same part or column twice is a `TypeError`, and nothing is written. Columns match in either case, and part ids match as UUIDs.
- **Undefined is not null.** A property left `undefined` in an answer answers nothing. Only `null` removes.

## Tests

`tests/core/test_dataDescriptionConfirm.ts` covers:

- confirming as it is versus a correction, with a derived report fresh or stale;
- an equal value counting as a confirmation;
- removal with `null`;
- accumulating `confirmed`;
- preserving unknown properties and stored nulls;
- copying the answer;
- conflicts: an old token, two writers, and a change during the write;
- `DataChanged`: stale, missing, or a changed input;
- a token conflict checked before freshness;
- read-only hosts and invalid descriptions;
- unknown `requires` and parts without `table@1`;
- malformed answers;
- ambiguous fields;
- the pure rules.

The import fixtures (`draft`, `imported`) moved to `tests/core/dataDescriptions.ts` so both test files share them.
