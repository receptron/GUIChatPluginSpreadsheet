# Data-description trial, step 2c-1 (#1835)

`readFiles` and `accept` from receptron/gui-chat-protocol#57, Revision 25 (§5 lines 71–74, §5 line 85). `accept` is the only writer that changes the snapshots, the membership, `format`, or what a part refers to. It builds on step 2b (#1833). Like the earlier steps it stays internal to the plugin; nothing calls it yet.

## Files

- `readFiles.ts`: `readFiles(files, ref, names)` first checks identity, as every read does (§5 line 66): it throws `DataMovedError` unless a description with `ref.id` is at `ref.path`, and `InvalidDescriptionError` when that description cannot be used (malformed, another schema, unreadable, oversized). It then reads the primary and the named members once each, and returns their bytes and snapshots. It throws `FilesUnavailableError` listing every file that is absent, too large to verify, or unreadable, and `TypeError` for a name that is not a canonical member name or is given twice.
- `acceptEdit.ts` (pure): `applyAccept(stored, rebuilt, derivedFrom, context, newInterpretation)`. It returns the accepted description, a refusal that needs a user decision, or a problem with the call.
- `accept.ts` runs these steps in order:
  1. Copies the arguments.
  2. Validates their shape.
  3. Requires `writeIf`.
  4. Reads with `readVerified`.
  5. Requires a usable description, then the same token. With an `answer` it also requires `fresh`.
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
  - **Confirmations: `accept` clears every stored `confirmed` list it writes, then adds only what `answer` names.** That holds on the parts and on the dataset-wide table. Invariant 3 asks that only properties re-derived unchanged from the same cells stay confirmed, and clearing all of them satisfies "only". Keeping the ones that qualify is 2c-2.
  - **Losing unknown content is refused, with no `dropUnknown` yet.**
- **A structural answer is recorded by `accept` itself (§9 line 144).** `answer` names the settings and field properties the user answered, in the shape of a `confirm` answer without `set`. The new values are in `rebuilt`. `accept` adds those names to `confirmed` on the accepted reading in the same write, and refuses an answer that does not fit it: a column it lacks, or a setting it does not hold (absent exclusions and missing-value texts can be confirmed). `accept` does not judge whether the rebuilt reading differs from the stored one: telling two spellings of the same reading apart (`$A$1` and `A1`, defaults written out, parts in another order) needs the reader, and each attempt to normalise by hand left another spelling. The caller sends an answer that leaves the reading as it was to `confirm` (§5 line 70, §9 line 144). One sent to `accept` anyway costs a new interpretation, as every `accept` gives (§5 line 71): derived data goes stale, never wrongly fresh. Recording a field's column as confirmed is not possible yet, since `table@1` confirms only role, type and unit; that is 2c-2. A setting counts as held only when its value is defined. The dataset must be `fresh` against the description the question was asked with, and `derivedFrom` must be the files it already lists (§5 line 72). Recovery calls on stale data give no `answer`.
- **Recovery follows §5 lines 79–83.**
  - `accept` stops with `DataChangedError` when the primary is gone, or anything is in `unverifiedLocal` or `unverifiedInputs`, whatever the call says.
  - A derived dataset whose own files are unchanged but whose inputs changed is refused even with `detachInputs`. It is recomputed and published, not accepted.
- **The operation is bound to the files the user was shown (§5 line 68).** `derivedFrom.discarded` gives the observed state of each stored member the rebuilt reading drops: its snapshot, or `null` when it was absent. It must name exactly those members. `accept` rereads them, and a member that came back, or changed, gives `FilesChangedError`.
- **Checks in order: the call's shape, then a usable description, the token, the recovery stop, and the files.** An invalid description gives `InvalidDescriptionError`. A description too large to verify gives `DataChangedError`. A token mismatch gives `DescriptionConflictError`. Files that differ from `derivedFrom` give `FilesChangedError`, and files that cannot be read give `FilesUnavailableError`. Files over `VERIFY_MAX_BYTES` cannot be accepted (§5 line 71).
- **What `accept` writes.** It copies the stored description and replaces only what it owns:
  - `format`.
  - The snapshots from `derivedFrom`. A stored snapshot that still describes the same bytes is kept as it is, with whatever else it holds. One holding more than the hash and size is not replaced for other bytes, nor removed with its member: that is refused until `dropUnknown`.
  - `members`, from the rebuilt list. A member keeps the stored member's other properties when the names match.
  - `parts`, from the rebuilt list. A kept part (same id) keeps the stored part's other properties, extensions other than `table@1`, and annotations. Its `requires` and its reading come from the rebuilt part alone.
  - The dataset-wide `extensions`: the same merge.
  - `requires`.
  - A new `interpretation`, always.

  The `table@1` reading comes only from `rebuilt`. A stored reading is never carried onto new bytes.
- **Unknown content is neither lost nor replaced (§5 line 85).** `accept` refuses with `AcceptRefusedError` in these cases:
  - A removed part carries anything it does not know: another extension, an annotation, a property, or unknown table content.
  - A removed member carries an unknown property.
  - A rebuilt value differs from the stored one for an unknown property of a kept part or member, an extension other than `table@1`, or an annotation. Values are compared as JSON structure regardless of key order, with numbers compared by `Object.is`, so `-0` differs from `0`.
  - On a kept part, or the dataset-wide table, an unknown property of the stored table or its CSV dialect is missing from the rebuilt one, or has another value.
  - Each stored field or exclusion with unknown properties needs a rebuilt one of its own that holds them all, so one rebuilt field cannot keep two stored fields' content. Items with the most to keep are paired first. A pairing this does not find is refused, never guessed. Which field gets the content is the caller's call.
- **`inputs` (§5 line 74).** They are kept when the dataset is `fresh` and `derivedFrom` names the same files with the same snapshots, dropping none. Otherwise `accept` is refused unless `detachInputs: true` is given, which removes them. Whether its own files changed is decided on `derivedFrom` against the stored snapshots: the primary, each kept member, and each dropped member as observed. The final check holds the files to `derivedFrom`, so the decision agrees with what is written, and a membership the call proposes does not count as a change. A detach is refused when an input holds content this writer does not know. A detach is not bound to the inputs' bytes: it writes nothing derived from them, and the branch of the recovery table depends only on its own files, which are bound.
- **Refused before writing:**
  - an unknown extension in `requires`, stored or rebuilt, at the dataset or a part (§7);
  - a result whose `table@1` reading names cells not yet checked (`readsUncheckedCells`: any non-CSV reading, or one naming a sheet), until the workbook reader lands, since §7 has `accept` refuse a sheet the bytes lack;
  - a result that is not a valid description.
- **Arguments are plain JSON, checked as given before the copy.** The rule is stated whole rather than case by case: plain objects (or no prototype) and plain arrays only; every own key a string, enumerable, and a value rather than a getter; an array holding exactly its canonical indices (non-negative integers below its length) and `length`, the only property that may be hidden; numbers finite and not `-0`; nesting at most `MAX_JSON_DEPTH`, since comparing and copying recurse and a deeper value (or a cycle) would overflow the stack. Anything else (a Date, a class, `undefined`, a hole, a hidden property) is copied, compared or written as something other than what was passed, so `accept` refuses it before comparing anything. The private copy is made through JSON itself and must compare equal to what was given, so what is checked is what is written. A part or dataset carrying another version of an extension this writer knows (`table@2`), stored or rebuilt, is refused like an unknown `requires`, since §7 says such a move replaces `table@1`.

## Tests

`tests/core/test_dataDescriptionAccept.ts` covers:

- `readFiles`: what it returns, reading each file once, the refusals, and malformed names.
- Accepting a changed primary: new snapshots, a new interpretation, and `fresh` afterwards.
- A replaced member, with an added and a removed member.
- Kept parts and members keeping unknown content, and the merge order.
- Every refusal writing nothing:
  - an old token or a concurrent writer;
  - files changed since `derivedFrom`, or unavailable, a dropped member that came back included;
  - recovery stops on what could not be verified;
  - `answer` on stale data, with other files, with values, or not fitting the reading;
  - inputs without `detachInputs`, and inputs alone changed;
  - replaced unknown content, and one rebuilt field for two stored ones;
  - unknown `requires`;
  - unchecked cells;
  - lost unknown content;
  - invalid and oversized descriptions;
  - a read-only host.
- Confirmations cleared.
- Arguments copied before any await, and refused unless plain JSON.
