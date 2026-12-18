# Release 6.2.0 (#1820)

## Why now

npm has 6.1.0. The short `SYSTEM_PROMPT` and the `help` argument (#1818) are merged but not released.

## Changes

- `package.json`: version 6.2.0. A minor: one new optional argument, no export removed or changed incompatibly.
- `docs/ChangeLog.md`: the Unreleased section becomes 6.2.0.

## After merge

1. `git fetch origin`, then tag this PR's merge commit `@gui-chat-plugin/spreadsheet@6.2.0` after checking that it is on
   `origin/main` and its `package.json` says 6.2.0, and push the tag.
2. From a clean checkout of the tag: `yarn install --frozen-lockfile`, then
   `npm publish --access public --registry https://registry.npmjs.org/` (`prepublishOnly` builds `dist/`).
3. `npm view @gui-chat-plugin/spreadsheet version gitHead`: 6.2.0 and the tagged commit.
4. Create the GitHub release from the ChangeLog section, with absolute links.
