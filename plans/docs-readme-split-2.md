# README split, part 2 (#1582)

Part 1 (`plans/docs-readme-split.md`) rewrote the opening and split the reference sections into `docs/`. The engine
split (#1554) then moved `docs/functions.md`, the engine guide and the API report to receptron/agentcalc, and
agentcalc got its own README. Part 2 finishes the job: the engine is described in agentcalc only, and this
repository describes the plugin and links there for anything the engine decides.

## Audit

- `README.md` already links to agentcalc for functions, the engine and the API report. Its feature bullets name a
  few functions each, as a summary with a link, not as a list to keep in step.
- `docs/engine.md` holds the plugin's export table and links to agentcalc. Nothing to move.
- `docs/workbook-features.md`:
  - "Working on the card" opens with a second, partial function list (Mathematical, Text, Date, Logical, Lookup,
    Financial) that duplicates agentcalc's `docs/functions.md` and has already fallen behind it.
  - "Workbook functions" holds the engine's rules for a workbook's own functions (QuickJS limits, no regular
    expressions, arguments, return values, one instance per workbook) and for circular references and iterative
    calculation. Those are what `agentcalc` and `agentcalc/custom-functions` do.
  - "Pivot tables" holds GETPIVOTDATA's full rules, a function of the engine.
- `docs/import-export.md` and `docs/workbook-features.md` say "(see Tables)", "(see Defined names below)" and the
  like, left from the single README: plain text, not links, and two of them name sections no page here has (tables
  and defined names are documented only in agentcalc).
- agentcalc's `docs/functions.md` speaks of the plugin (its tool, its reply, its download, its page). The agentcalc
  PR rewords those in the engine's terms; the plugin-side sentences come here.
- The documented-functions checks: agentcalc's `tests/engine/test_functionsDoc.ts` checks its `docs/functions.md`
  against the registry; this repository's `tests/core/test_documentedFunctions.ts` checks the model guidance and the
  samples. Neither reads a file this change moves, so no source path changes.

## Changes

- `docs/workbook-features.md`:
  - The partial function list becomes one line linking to agentcalc's functions page.
  - "Workbook functions" keeps what the plugin adds (the reply, the View, `readCalculatedRange` and
    `calculatedRange`, the .xlsx setting) and links to agentcalc's "A workbook's own functions" and "Circular
    references and iterative calculation" for the rest. The rules moved there in the agentcalc PR.
  - GETPIVOTDATA keeps its example and links to agentcalc's Lookup & Reference section, where its rules moved.
  - A new "Tables and defined names" section: the fields, the reply's listing and problems, `explain`, `dependents`
    and `precedents` following names, and the download and import, with links to agentcalc for how formulas read
    them. Its sentences come from agentcalc's page, checked against `tableNotes.ts` and `definedNameNotes.ts`.
- Every "(see …)" in `docs/import-export.md` and `docs/workbook-features.md` becomes a link to its section.
- README lists the new section among the workbook-features links.

Order: the agentcalc PR merges first, so the anchors this page links to exist.

## Checks

- A link check over README and `docs/`: every relative link and anchor resolves, and every link into agentcalc
  names a heading its page has.
- `yarn format`, `yarn lint`, `yarn build`, `yarn typecheck`, `yarn test`, `yarn test:engine`, `yarn docs`.
