# The zip check's trailing-bytes case on Node 22 (#1875)

## Why

The daily wide CI failed on Node 22: `tests/core/test_zipInflate.ts` "refuses compressed bytes that are not one whole
stream" expected a part with bytes after its deflate stream to be refused. Node 22's `DecompressionStream("deflate-raw")`
does not reject such bytes, nor do early Node 24 releases; later releases throw `ERR_TRAILING_JUNK_AFTER_STREAM_END`. PR CI runs Node 24 only.

The unpacked-size bound holds on both runtimes, so this is a difference in strictness, not a safety hole.

## Decision

The owner chose a runtime-aware test: it first asks the runtime's decompressor whether it rejects trailing bytes, and
expects the refusal where it does and acceptance where it does not. A cut stream and bytes that are not deflate stay
refused on every runtime. The README names the difference.

## Changes

- `tests/core/test_zipInflate.ts`: the trailing-bytes case moves to its own test with `rejectsTrailingBytes`.
- `README.md`: one note beside the runtime requirements.

## Verification

- The zip tests pass on Node 26 and Node 22; the old test fails on Node 22 for this case only.
