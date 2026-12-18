# Release 6.1.0 (#1816)

## Why now

npm has 6.0.0. Cell styles, rich text, new pivot values, the model guidance, and agentcalc 1.1.0 to 1.4.0 are merged
but not released.

## Changes

- `package.json`: version 6.1.0. A minor: features and fixes, no export removed or changed incompatibly.
- `docs/ChangeLog.md`: the Unreleased section becomes 6.1.0. Entries are added for the user-visible PRs since 6.0.0 that
  did not write one: #1780, #1787, #1795, #1799, #1789, #1783, #1798, #1802 and #1803.
- No line for PRs that change only tests, internals or the docs' layout: #1769 to #1779, and #1793.

## After merge

1. `git fetch origin`, then tag this PR's merge commit `@gui-chat-plugin/spreadsheet@6.1.0` after checking that it is on
   `origin/main` and its `package.json` says 6.1.0, and push the tag.
2. From a clean checkout of the tag: `yarn install --frozen-lockfile`, then
   `npm publish --access public --registry https://registry.npmjs.org/` (`prepublishOnly` builds `dist/`).
3. `npm view @gui-chat-plugin/spreadsheet version gitHead`: 6.1.0 and the tagged commit.
4. Create the GitHub release from the ChangeLog section, with absolute links.
