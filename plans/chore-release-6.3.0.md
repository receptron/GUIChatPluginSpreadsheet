# Release 6.3.0 (#1872)

## Why now

npm has 6.2.1. The data-description work (the tool's `data` argument, `ToolResult.dataRefs`, `writeIf` taken from
gui-chat-protocol 2.4.0), the zip unpacking limit (#1858) and agentcalc 1.5.0 (#1852) are merged but not released.
MulmoChat already provides `writeIf` and waits for a published version to move to.

## Changes

- `package.json`: version 6.3.0. A minor: the tool gains an optional argument, no export is removed or renamed. The
  peer `gui-chat-protocol` range is `^2.4.0` since #1854; the ChangeLog says so under Changed.
- `docs/ChangeLog.md`: a 6.3.0 section.

## After merge

1. `git fetch origin`, then tag this PR's merge commit `@gui-chat-plugin/spreadsheet@6.3.0` after checking that it is on
   `origin/main` and its `package.json` says 6.3.0, and push the tag (with the owner's go-ahead).
2. From a clean checkout of the tag: `yarn install --frozen-lockfile`, then the owner runs
   `npm publish --access public --registry https://registry.npmjs.org/` (`prepublishOnly` builds `dist/`).
3. `npm view @gui-chat-plugin/spreadsheet version gitHead`: 6.3.0 and the tagged commit.
4. Create the GitHub release from the ChangeLog section, with absolute links.
