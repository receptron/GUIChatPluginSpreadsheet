# refactor: take writeIf, WriteConflictError and DataRef from gui-chat-protocol 2.4.0 (#1853)

## Problem

The data-description trial declared its own host contract (`DescriptionFiles`, `WriteExpectation`, `WriteIf`, `WriteConflictError`, `DataRef`). gui-chat-protocol 2.4.0 publishes them, so hosts implement the protocol's `FileOps.writeIf` and throw the protocol's error. The plugin recognised a lost write with `instanceof` on its own class, so a host's own error class or another copy stopped an import instead of trying the next name, and an update failed plainly instead of with `DescriptionConflictError` (deferred on #1832).

## Approach

- `gui-chat-protocol` `^2.4.0` in devDependencies and peerDependencies. The protocol stays external to the bundle (the host's copy is used), and the plugin now imports a 2.4.0 runtime function, so the peer floor rises with it (decided by the user).
- `DescriptionFiles` becomes `FileOps`; `WriteIf` is `NonNullable<FileOps["writeIf"]>`; `WriteExpectation`, `WriteConflictError` and `DataRef` come from the protocol and the private copies are deleted.
- Both conflict checks (`createPrimary` in `importData`, `replaceDescription`) use `isWriteConflictError`.
- README: the error a host's `writeIf` rejects with, and the peer range.

Out of scope: filling in `ToolResult.dataRefs` (a separate PR, decided by the user). No version bump.

## Verification

- Clean install (`rm -rf node_modules && yarn install --frozen-lockfile`) then the full local chain.
- New tests: a host rejecting with its own class named `WriteConflictError` makes the import take the next name and an update report `DescriptionConflictError`; an ordinary error still stops both. Each is checked by putting `instanceof` back.
