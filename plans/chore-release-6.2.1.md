# Release 6.2.1 (#1823)

## Why now

npm has 6.2.0. The move to agentcalc 1.4.1 (#1822) is merged but not released.

## Changes

- `package.json`: version 6.2.1. A patch: only the agentcalc pin moves; no export, argument or prompt changes.
- `docs/ChangeLog.md`: the Unreleased section becomes 6.2.1.

## After merge

1. `git fetch origin`, then tag this PR's merge commit `@gui-chat-plugin/spreadsheet@6.2.1` after checking that it is on
   `origin/main` and its `package.json` says 6.2.1, and push the tag.
2. From a clean checkout of the tag: `yarn install --frozen-lockfile`, then
   `npm publish --access public --registry https://registry.npmjs.org/` (`prepublishOnly` builds `dist/`).
3. `npm view @gui-chat-plugin/spreadsheet version gitHead`: 6.2.1 and the tagged commit.
4. Create the GitHub release from the ChangeLog section, with absolute links.
