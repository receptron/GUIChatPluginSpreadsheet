# test: zip unpack check cases left from the #1858 review (part of #1832)

## Tests (`tests/core/test_zipInflate.ts`)

- With a stand-in decompressor whose output never ends, a part's stream is cancelled once it passes the declared size, and only a read or two past it are asked for.
- With the real decompressor wrapped to count open streams, a package of several deflated parts opens one stream per part and never two at once.
- The existing helper that swaps `DecompressionStream` is shared by both.

## Wording

- `src/core/zipInflate.ts`: only deflated parts are unpacked, and the size is passed by at most one chunk before the stream stops.
- `plans/fix-1849-zip-inflate-bound.md`: the same, for what is unpacked in all.

## Not covered

Running the check under a browser's `DecompressionStream`: the repository has no browser test runner. Node's implementation is the one tested.
