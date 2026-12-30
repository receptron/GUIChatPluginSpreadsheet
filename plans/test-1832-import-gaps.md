# test: pin the import, listing and show cases left from their reviews (part of #1832)

## Scope

Non-blocking test gaps recorded on #1832 from the reviews of #1831 (the write path), #1836 (an unchecked format), #1846 (listDescriptions) and #1856 (dataRefs). The implementation already handles each; these tests make a regression fail. No production code changes.

## Cases

- `importData` writes a CSV's bytes as given, a byte-order mark included, and its description describes those bytes. The in-memory host strips a byte-order mark when it reads, so the test captures what `writeIf` was given.
- After another writer wins the create of `sales.csv`, an import passes over `sales (2).csv`, which holds only a leftover description, and takes `sales (3).csv`; the leftover stays as it was.
- `listDescriptions` lists a description it cannot read, and one too large to verify, as unusable.
- `data.show` with a window (`fieldOffset`, `part`) reports only the dataset's id and path in `dataRefs`.
- A table reading on `application/octet-stream` naming no sheet reads unchecked cells.

## Verification

Each case's defect was put into the code (bytes decoded as text, the description file not checked, an unreadable description listed as none, the window copied into the ref) and the new tests failed on it.
