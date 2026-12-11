# Clear the scoria alerts in src (#1608)

scoria's code-scanning alerts under `src/`: import cycles, unused exports (knip), god files, and two
duplicated blocks. No behaviour changes in any of them.

## PR 1: import cycles and unused exports

### Cycles

scoria uploads at most twenty cycles; madge over all of `src` finds more. This PR breaks every cycle that
runs through a type, and leaves the ones that run through code for the next PR.

Most engine cycles run through `src/engine/types.ts`, which imported the shapes it names from the modules
that read them (`definedNames.ts`, `tables.ts`, `pivotTables.ts`, `iterativeCalculation.ts`), and those
modules import `types.ts` back. Shapes move to leaves; the reading code stays where it is.

- `DefinedNameSpec`, `TableSpec` and `IterationOutcome` move into `types.ts` itself: plain shapes of
  `SheetData` and `CalculatedSheet`, with no imports.
- `PivotTable` needs the pivot's lists (`PIVOT_FUNCTIONS`, `DATE_GROUPS`, `SHOW_VALUES_AS`) its field types are
  derived from, so the lists, their types, `PivotFilter` / `PivotItem` and `PivotTable` move to a new leaf
  `pivotSpec.ts` that imports only `CellCoordinates`. The guards and readers stay in `pivotOptions.ts`,
  `pivotFilters.ts` and `pivotTables.ts`.
- Two-module type cycles: `Aggregate` moves next to its use in `functions/groupFunctionLayout.ts`;
  `ColumnType` into `query/queryExpressions.ts`; `TablesOpened` into `core/xlsxTableImport.ts`;
  `ReferenceOf`, `KnownPoints` and `SolveGoal` into leaves of their own (`referenceOf.ts`,
  `functions/knownPoints.ts`, `core/solver/solveGoal.ts`); `functions/equilibration.ts` names
  `number[][]` itself rather than importing `Matrix` from `matrix-math.ts`, which imports it.
- In `src/core`, `SHEET_OBJECT_FIELDS` and `SheetObjectField` move from `sheetObjectEdit.ts` to a leaf
  `sheetObjectFields.ts`, which `types.ts` can import without reaching `sheetGuards.ts` back.

Importers switch to the new homes. No module re-exports a moved name. The published engine API keeps every
name and shape; `docs/engine.api.md` (checked by `tests/api/test_engineApiReport.ts`) does not change.

Left for the next PR: the cycles through code, `calculator.ts` ↔ `dataTableFill.ts` (`normalizeData`) and
the `core` ring through `workbookCells.ts`, `filteredEngineSheets.ts`, `calculationErrors.ts` and
`vue/xlsxCells.ts`.

### Unused exports

`moveProblem`, `sheetObstacles`, `pastedArea`, `MAX_PERIODS`, `bcaShares`, `acceleration` and `storedCallName`
are each used only inside their own file, and none is reachable from a package entry point: drop the `export`.
`RefusedTable` joins them once `TablesOpened` sits beside it.

### Proof

- Typecheck and the full suite (`yarn test`, `yarn test:engine`, `yarn test:fixtures`) pass with the same
  counts before and after.
- Every `src` module is transpiled (types erased) in the old and new trees and the emitted JavaScript compared
  file by file: the only differences are import lines, the moved constants appearing in their new module
  unchanged, and the dropped `export` keywords.
- madge over `src` finds no cycle through a type.
- `yarn quality` no longer reports a cycle or these unused exports.

## Later PRs

God files (`View.vue`, `calculator.ts`, `workbookEdits.ts`, `definition.ts`) are split only where the split can
be shown to preserve behaviour; any left whole is costed in that PR.
