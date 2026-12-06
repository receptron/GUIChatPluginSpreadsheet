# fix: build before publish (#637)

## Problem

`npm publish` packs the `dist/` on disk. `dist/` is gitignored and nothing rebuilt it, so 5.4.0–5.7.0 all shipped one bundle built on 2026-12-02.

## Change

- `package.json`: `"prepublishOnly": "yarn build"`, so every publish builds from the checked-out source first.
- Version 5.7.1, with a ChangeLog entry saying which published versions were affected.

## Verification

- `npm publish --dry-run` runs `prepublishOnly` (`yarn build`) and rewrites `dist/` before packing. `npm pack` does not run it.
- After publishing, `npm pack @gui-chat-plugin/spreadsheet@5.7.1` contains SPARKLINE, ANCHORARRAY and the other functions added since 2026-12-02.
