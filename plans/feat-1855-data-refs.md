# feat: report datasets in ToolResult.dataRefs (#1855)

## Problem

gui-chat-protocol 2.4.0 adds `ToolResult.dataRefs`: the datasets a call read (`"input"`) or produced (`"output"`), by reference, so a host can track dataset use without parsing model text. The `data` argument knows its refs but did not report them.

## Approach

- `DataAnswer` gains an optional `dataRefs`, which reaches the host as `ToolResult.dataRefs` (the data call returns the answer as its result).
- `data.import`: the new dataset as `"output"` only; the file it copied is not a dataset.
- `data.show`: the shown dataset as `"input"`.
- `data.list`: none; it reads descriptions, not datasets.
- The ref objects are the ones the request and the import already built, holding only `id` and `path`.
- Model-facing text is unchanged. README notes the field.

## Verification

- `tests/core/test_dataTool.ts`: an import reports `output`, a show `input`, a listing nothing, each ref equal to the one the reply names.
- Mutations (import reported as input, import keeping the show's refs) fail the test.
- `yarn format`, `lint`, `build`, `typecheck`, `test:all`, `test:dist`.
