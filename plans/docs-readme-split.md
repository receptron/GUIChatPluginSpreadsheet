# README split, part 1 (#1582)

Part of #1582 (part 2, agentcalc's own README, goes with #1554). Scope as decided on #1582: rewrite the opening,
move the long reference sections into `docs/` with a short summary and link left in README, turn the edit-op
table into one subsection per op, check every command and example against the code, and move
`test_documentedFunctions`' source path with the function list.

## Pages

Sections move whole, in their order, so a branch that edits README conflicts only where a section moved.

| Page                        | Sections (old README `##` headings)                                                                                                                                                                   |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/functions.md`         | Supported Functions through Differential equations (every analysis section)                                                                                                                           |
| `docs/workbook-features.md` | Working on the card (the old feature bullets), Cell styles through Scenarios, then Workbook functions (a workbook's own functions and the reply options: explain, goal seek, solve, audit, profile …) |
| `docs/import-export.md`     | Download to Excel, Open an Excel or OpenDocument file, CSV and TSV, JSON and JSON Lines                                                                                                               |
| `docs/edit-ops.md`          | "Editing a saved workbook in place" (from Saving workbooks), its table turned into one `###` per op                                                                                                   |
| `docs/engine.md`            | Package Exports, Using the engine on its own (part 2 moves this page to agentcalc)                                                                                                                    |

README keeps: the title and badges, a new opening (what the plugin is, what sets it apart, the pages), SheetJS,
Installation, Usage, Saving workbooks (host integration) without the edit-op subsection, Upgrading from 2.x,
Development, Test Prompts, License, Related.

## Readers of README

- `tests/engine/test_documentedFunctions.ts` reads the "Supported Functions" section: its path moves to
  `docs/functions.md`.
- Comments that say the suite reads README (`.github/workflows/pull_request.yaml`,
  `.github/actions/changed-scope/action.yml`) and the one naming README as the function list
  (`src/vue/functionCatalog.ts`) name the new page. Test comments saying "as the README says" refer to the
  documentation as a whole and are left, so the change touches no more test files than it must.
- CI's ubuntu test job runs on docs-only changes too, so a change to `docs/functions.md` is still tested.

## Proof that nothing is lost

A script compares the old README with the new README and `docs/` pages:

- each moved section's body is found whole, line for line, in its page; each kept section in README;
- every non-heading line of the old README is in the new set, except the rewritten opening and the edit-op
  table rows, listed by the script; each table row's cells (op, fields, effect) are in `docs/edit-ops.md`;
- lines changed only to fix a link or a pointer that moved are listed with their old and new text;
- every backticked function name survives. The script prints the counts.

A second script checks every relative link and anchor in README and `docs/`.

## Corrections found while checking examples

- STL and MSTL said "a blank or text point is `#VALUE!`", but they read the series through the shared `seriesArg`, which
  takes text that is a number as that number. The wording (page and `stl.ts` header) now says so, and
  `test_stlRules.ts` pins it, typed as text and as a formula's text answer.
- Package Exports lacked the `./core` entry `package.json` publishes; it is added as a row.
- The SheetJS note now says the build bundles SheetJS, so a host installs nothing for it.
