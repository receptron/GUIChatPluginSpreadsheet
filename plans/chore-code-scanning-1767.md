# chore: clear the scoria code-scanning alerts outside the engine (#1767)

## What

Every open code-scanning alert comes from scoria. Those under `src/engine` and `tests/engine` move to
receptron/agentcalc with the engine cut (#1756) and are left alone. This plan clears the rest.

Reproduce them locally as scoria finds them:

- oxlint as scoria runs it: `node_modules/.bin/oxlint -D correctness -W suspicious -W perf --format json .`
- `npx knip` for unused exports
- jscpd for duplicated blocks
- scoria's file-shape probe: a source file whose non-blank lines pass `GOD_FILE_LINES` (in
  `node_modules/scoria/dist/probes/file-shape.js`) is a god-file

## PRs

Each one can be reverted on its own.

1. **Tests #1756 does not touch.** These are `tests/core/test_xlsxStyleImport.ts` (a helper hoisted to module scope)
   and `tests/vue/pivotEditorProtection.test.ts` (awaiting in a loop becomes `it.each`, one test per case, with the
   same assertions). This PR carries this plan and may merge before #1756.
2. **The other tests.** These are `consistent-function-scoping`, `no-shadow`, `no-await-in-loop` and `no-map-spread`
   in `tests/core` and `tests/vue`, and the duplicated block in `tests/vue/test_xlsxSheetLayout.ts`.
3. **src/core lint.**
   - `no-accumulating-spread` in `mergedCells.ts`;
   - `no-map-spread` in `cellMoveEdit.ts` and `tableGrowth.ts`;
   - the unused export in `paths.ts`, which is only un-exported.
     Each rewritten function is compared against a verbatim copy of the old one over generated inputs.
4. **`definition.ts`.** Schema parts of `TOOL_DEFINITION` move to their own modules, and `SYSTEM_PROMPT` stays where it
   is, unchanged. The proof is the whole exported value: the old `TOOL_DEFINITION` and `SYSTEM_PROMPT` deep-equal the
   new ones.
5. **`workbookEdits.ts`.** This is split by concern, but only if a differential of the old file against the new one,
   over generated edit calls, shows identical results. Otherwise it is declined with the risk recorded on #1767.
6. **`View.vue`.** This is split only where it can be shown not to change what renders or when it updates. Otherwise
   it is declined with the risk recorded on #1767.

## Order

Nothing that touches a file #1756 changes merges before #1756. Once #1756 is in, each PR merges main in, reruns the
gate, and restarts its review count. After the merges, the next scoria upload on main has to show the alerts closed.
