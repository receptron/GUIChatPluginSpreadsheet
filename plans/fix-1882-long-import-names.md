# Refuse an import name too long to keep beside its description (#1882)

## Why

The tool takes file names up to 255 characters. An import writes the data file, then its description,
`<name>.gcmeta.json`. On disk the description's name can be over the file system's limit (`ENAMETOOLONG`), so the import
ends in `IncompleteImportError` with the data file kept and no description. Linux bounds names in UTF-8 bytes, so a
non-ASCII name hits this at far fewer characters.

## Decision

The owner chose to refuse before writing anything (on #1832). The longest name an import may store is the description
beside the last free name it tries: the name after the reserved-suffix rename, numbered as the last attempt, plus
`.gcmeta.json`. When that, in any spelling a host may store it under (the host normalisations `paths.ts` already
knows: compatibility and case mapping can lengthen a name), is over 255 UTF-8 bytes, `importData` throws a `RangeError` asking for a shorter name.

## Changes

- `src/core/dataDescription/importNames.ts`: `longestStoredName`, `isNameTooLongToStore`, `MAX_STORED_NAME_BYTES`.
- `src/core/dataDescription/importData.ts`: the folder and name checks move into `requireImportPlace`, which adds the refusal.
- Tests: the boundary in ASCII and in three-byte characters, the reserved rename, refusal writing nothing (library and
  tool), and an import at the limit keeping both files. Two tool tests that imported names past the new limit use the
  longest importable name.
- README: the refusal beside the name bounds.

## Verification

- Disabling the refusal makes the refusal tests fail; the suites pass with it.
