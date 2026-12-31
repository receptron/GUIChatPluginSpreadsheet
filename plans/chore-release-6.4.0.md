# Release 6.4.0 (#1885)

## Why now

npm has 6.3.0. Paging across a description's readings (#1880), the per-page bound on description files a listing
reads (#1879) and the refusal of an import name too long to keep beside its description (#1883) are merged but not
released.

## Changes

- `package.json`: version 6.4.0. A minor: `data.show` gains the optional `excludeOffset`; no export is removed or
  renamed. Dependencies and peers are unchanged.
- `docs/ChangeLog.md`: a 6.4.0 section.

## After merge

1. `git fetch origin`, then tag this PR's merge commit `@gui-chat-plugin/spreadsheet@6.4.0` after checking that it is on
   `origin/main` and its `package.json` says 6.4.0, and push the tag (with the owner's go-ahead).
2. From a plain clone (not a worktree, so npm records `gitHead`) checked out at the tag: `yarn install --frozen-lockfile`,
   then the owner runs `npm publish --access public --registry https://registry.npmjs.org/` (`prepublishOnly` builds
   `dist/`).
3. `npm view @gui-chat-plugin/spreadsheet version gitHead`: 6.4.0 and the tagged commit.
4. Create the GitHub release from the ChangeLog section, with absolute links.
