# fix: THIRD_PARTY_NOTICES covers everything taken from Formulon and IronCalc (#908)

Part of #680.

## Problem

`THIRD_PARTY_NOTICES` ships in the npm package. It lists the code ported from Formulon and one data file,
but not `src/engine/lenbWidths.ts` (generated from Formulon's `tools/dbcs/lenb_widths.json`), nor any test
material copied from Formulon's oracle goldens, Formulon's LENB sweep, or IronCalc's test workbooks.

## Source commit

The LENB fixture's `source` names commit e49de9e5fcd9308af6d1f4849fc33f14a6c1db4e, the commit the notice
already pins, and its runs equal `jis0208` in `tools/dbcs/lenb_widths.json` at that commit. The fixtures
that name no commit were checked against the goldens at that commit: their formulas are found there.

## Change

- Data in the package: add `src/engine/lenbWidths.ts` under the existing "data taken from Formulon at the
  same commit" entry, with its Formulon path.
- New section for test material, saying it is in the repository but not in the npm package:
  - `tests/engine/fixtures/lenb-widths-mac-ja.json`, from `tools/dbcs/lenb_widths.json` (key `jis0208`);
  - every fixture in `tests/engine/fixtures/` whose `source` names formulon, and the test sources that write
    out answers recorded in Formulon's goldens, from `tests/oracle/targets/*/golden` and
    `tests/oracle/external/ironcalc/golden`;
  - IronCalc (MIT OR Apache-2.0, taken under Apache-2.0): `tests/engine/fixtures/convert-reference.json`
    from its CONVERT workbooks, and the tests that write out answers saved in its workbooks.
- The test-material entries are rules over files (the `source` field, the header comment), so a new
  fixture following the convention is covered without editing the notice.

## Sweep

Grep for formulon, IronCalc, Apache, MIT, "ported", "taken from", "derived from", LibreOffice, Gnumeric,
Numerical Recipes over the repository. Files that only cite a third party as evidence of Excel's
behaviour, or follow another program's documented rule without copying its code or data, are not listed.

## Verification

Docs-only: `yarn format:check && yarn lint && yarn build && yarn typecheck`. Codex checks the notice
against the grep.
