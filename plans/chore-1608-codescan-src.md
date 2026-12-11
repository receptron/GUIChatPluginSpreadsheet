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

- Typecheck and the full suite (`yarn test`, `yarn test:engine`, `yarn test:fixtures`) pass.
- Every `src` module is transpiled (types erased) in the old and new trees and the emitted JavaScript compared
  file by file: the only differences are import lines, the moved constants appearing in their new module
  unchanged, and the dropped `export` keywords.
- madge over `src` finds no cycle through a type.
- `yarn quality` no longer reports a cycle or these unused exports.

## PR 2: the cycles through code

The cycles PR 1 left each run through a function or a constant, so the function moves, verbatim, to a module
that does not import back:

- `normalizeData` leaves `engine/calculator.ts` for `engine/normalizeData.ts`, which `calculator.ts` and
  `dataTableFill.ts` both import; the engine barrel (`engine/index.ts`) lists the new module, so
  `import { normalizeData } from "../engine"` is unchanged. It also takes lines off the `calculator.ts` god file.
- `core/shownCellFormat.ts` imported `numberFormatOf` from `vue/xlsxCells.ts`: core reaching into vue, and back
  into core through `vue/xlsxArrayFormulas.ts`. `numberFormatOf` and the helpers only it and the cell writer use
  (`writtenOf`, `writtenTextFormat`, `writtenDateFormat`) move to `core/cellNumberFormat.ts`.
- `ViewColumnFilter` moves from `core/filterViews.ts` to a leaf, `core/viewColumnFilter.ts`.
- `ERROR_SAMPLES` moves from `core/calculationErrors.ts` to `core/listedFew.ts`, the module that lists the
  samples, so `listedFew.ts` no longer imports the error report.
- `isBlankStored` moves from `core/workbookCells.ts` to a leaf, `core/blankStored.ts`, so `mergedCells.ts`
  no longer imports the calculated workbook.

Proof: as PR 1 (emitted JavaScript old against new, file by file), and each moved declaration's source text is
compared between the trees and found identical. madge over `src` finds no cycle.

## PR 3: the oxlint warnings in src

- `no-array-sort`: a sort of an array built on the spot (`xlsxUnlockedRanges.ts`, `vue/mergedNav.ts`) becomes
  `toSorted` with the same comparator.
- `consistent-function-scoping`: `ranged` (`cellMoveEdit.ts`) and the part mover inside `endMoved`
  (`referenceShift.ts`, as `partMoved`) move, verbatim, to module scope; neither reads a name of its scope.
- `no-shadow`: the inner name is renamed (`withBlockWritten`'s unused `_`, `reportText`'s `emptied`,
  `headOf`'s map parameter `written`).
- `no-map-spread` / `no-accumulating-spread` on arrays: an appended element becomes `concat`
  (`anova-math.ts`, `xlsxHiddenAxes.ts`), a key list `Array.from` (`definedNameExpansion.ts`).

Left: the object spreads in `map`/`reduce` (`cellMoveEdit.ts` `withCellsMoved`, `tableGrowth.ts`,
`mergedCells.ts` `readMerges`). The only rewrite oxlint offers is `Object.assign`, which is not the same on a
sheet read from a file: an own `__proto__` key that spread copies as data, `Object.assign` turns into a
prototype change.

Proof: each changed exported function (`unlockedRanges`, `overlaid`, `between`, `nextCellPastMerges`,
`withBlockMoved`, `withReferencesMoved`, `twoFactorTable`, `withDefinedNames`, `hiddenRuns`) is run old
against new over generated inputs and the answers compared whole; each changed site is broken in turn to
confirm the comparison notices. The renames are checked by emitted JavaScript differing only in the name.

## Left whole: the god files

`calculator.ts` is almost all `openSheet`, one closure over the calculation's shared state; moving it out
needs its options type and date-order helper in a third module and the published barrel re-checked, which
is its own change. `definition.ts` is the tool schema literal plus the frozen `SYSTEM_PROMPT` (#1274).
`workbookEdits.ts` and `View.vue` were split before; what is left is wiring, which would move with its
behaviour argued rather than proved. Each is costed in PR 3.
