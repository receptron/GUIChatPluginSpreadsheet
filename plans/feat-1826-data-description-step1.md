# Data-description trial, step 1 (#1826)

The spreadsheet trial of receptron/gui-chat-protocol#57, Revision 25. This step adds the description format and the freshness check as a pure module, `src/core/dataDescription/`. Nothing in the plugin calls it yet, and the package does not export it.

## Files

- `types.ts`: the §4 types and the constants (`DESCRIPTION_SCHEMA`, `DESCRIPTION_SUFFIX`, `VERIFY_MAX_BYTES`, which applies to descriptions too, and `SUMMARY_MAX_CHARS`).
- `paths.ts`: the §2 path rules.
  - `isCanonicalRelPath`.
  - `isDataRefPath`, which requires a path under `artifacts/`.
  - `artifactKey`, `descriptionKey` and `memberKey`.
- `guards.ts`: `descriptionProblem(value)`, which returns the first problem or null; `isDataDescription` is built on it. The guard validates without stripping anything. It checks:
  - schema, id and snapshots;
  - members: canonical names, unique, never a reserved suffix;
  - parts: UUID ids, unique;
  - extension and annotation ids, the `@scope/pkg:name@N` form or an unqualified protocol id;
  - one major version per family at each location;
  - `requires`;
  - the shape of `table@1`, with `sheet` required for workbook formats and `csv` required for CSV/TSV.
- `readVerified.ts`: `readVerified(files, ref)` (§6).
  - One observation per key in each call, shared with the direct inputs.
  - A description that is gone, or carries another id, throws `DataMovedError`.
  - A description that is malformed gives `state: "invalid"`.
  - Each file is classified as matches, changed, missing or oversized. An oversized file is one over `VERIFY_MAX_BYTES`; it is never read. A file whose `exists`, `stat` or `readBytes` fails is unverified, never missing.
  - An oversized description is `unverified`, its path in `unverifiedLocal`, with no token. An unreadable one is `invalid`.
  - A description whose member names the primary file itself is `invalid`.
  - Direct inputs are checked one level only. An input goes in `changedInputs` only when every one of its files was present and read. Otherwise it goes in `unverifiedInputs`.
  - The worst state wins.
- The token is the SHA-256 of the description bytes as read. `writeIf` will compare against this in step 2.

## Decisions

- **Where the module lives.** It goes in the plugin, not in gui-chat-protocol. Adding it to the protocol would publish an API the trial has not yet proved. It moves there after the second plugin's trial.
- **Hashing.** `sha256Hex(bytes)` is taken out of `contentVersion`, so both use one digest helper.
- **Host precondition.** `readBytes` must not hand out one buffer for concurrent reads, as `fs.readFile` never does. The bytes are copied before hashing, so later changes to the host's buffer do not matter. A serialising wrapper was tried in review and removed: it broke prototype-based hosts and could not cover concurrent calls.
- **Media types.** `format` must be `type/subtype`; parameters are not parsed, because formats compare without them.
- **Deferred to the step that wires CSV and xlsx in.** Checking `sheet` against matching workbook bytes needs the workbook reader. Step 1 checks only that `sheet` is present.

## Tests

`tests/core/test_dataDescription*.ts`, with `node:test`, over an in-memory `FileOps`. They cover both directions for the path rules and the guards, and the freshness rules of trial 2:

- a change to a member, the primary, an input's bytes, or an input's reading;
- a missing or oversized member or input;
- `DataMoved`;
- one observation for a shared path.
