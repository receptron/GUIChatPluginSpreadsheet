# Clear the scoria alerts in src (#1608)

scoria's code-scanning alerts under `src/`: import cycles, unused exports (knip), god files, and two
duplicated blocks. No behaviour changes in any of them.

## PR 1: import cycles and unused exports

### Cycles

Every engine cycle runs through `src/engine/types.ts`, which imported the shapes it names from the modules
that read them (`definedNames.ts`, `pivotTables.ts`, `iterativeCalculation.ts`), and those modules import
`types.ts` back. Shapes move to leaves; the reading code stays where it is.

- `DefinedNameSpec` and `IterationOutcome` move into `types.ts` itself: plain shapes of `SheetData` and
  `CalculatedSheet`, with no imports.
- `PivotTable` needs the pivot's lists (`PIVOT_FUNCTIONS`, `DATE_GROUPS`, `SHOW_VALUES_AS`) its field types are
  derived from, so the lists, their types, `PivotFilter` / `PivotItem` and `PivotTable` move to a new leaf
  `pivotSpec.ts` that imports only `CellCoordinates`. The guards and readers stay in `pivotOptions.ts`,
  `pivotFilters.ts` and `pivotTables.ts`.
- `Aggregate` moves from `functions/group-by-math.ts` to `functions/groupFunctionLayout.ts`, which
  `group-by-math.ts` already imports.
- In `src/core`, `SHEET_OBJECT_FIELDS` and `SheetObjectField` move from `sheetObjectEdit.ts` to a leaf
  `sheetObjectFields.ts`, which `types.ts` can import without reaching `sheetGuards.ts` back.

Importers switch to the new homes. No module re-exports a moved name. The published engine API keeps every
name and shape; `docs/engine.api.md` (checked by `tests/api/test_engineApiReport.ts`) does not change.

### Unused exports

`moveProblem`, `sheetObstacles`, `pastedArea`, `MAX_PERIODS`, `bcaShares`, `acceleration` and `storedCallName`
are each used only inside their own file, and none is reachable from a package entry point: drop the `export`.

### Proof

- Typecheck and the full suite (`yarn test`, `yarn test:engine`, `yarn test:fixtures`) pass with the same
  counts before and after.
- The moved declarations are compared as text between the old and new trees: each is identical apart from
  its `export` keyword staying.
- The runtime constants that moved are compared value for value by importing the old module (from
  `origin/main`) and the new one in one script.
- `yarn quality` no longer reports a cycle or these unused exports.

## Later PRs

God files (`View.vue`, `calculator.ts`, `workbookEdits.ts`, `definition.ts`) are split only where the split can
be shown to preserve behaviour; any left whole is costed in that PR.
