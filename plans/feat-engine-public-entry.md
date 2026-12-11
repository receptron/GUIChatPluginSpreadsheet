# feat: a stable public engine entry point (#1552)

Step 1 of making the calculation engine reusable by other projects. Step 2, a package of its own, is a later issue.

## Public surface

Two entries, each a curated file:

- `@gui-chat-plugin/spreadsheet/engine` ← `src/engine/publicApi.ts`
  - calculate: `calculateWorkbook`, `calculateSheet`, `SheetCalculateOptions`, `CalculateOptions`, `prefersDayFirst`
  - format: `formatNumber` (`"General"` included)
  - read formulas and addresses: `tokenizeFormula`, `FormulaToken`, `FormulaTokenKind`, `parseSingleCellRef`, `CellCoord`, `indexToColumn`
  - list functions: `registeredFunctionsByCategory`, `isRegisteredFunction`
  - types: `SheetData`, `SourceCell`, `SpreadsheetCell`, `StoredCellValue`, `CellValue`, `RowSpan`, `CalculatedSheet`, `FormulaInfo`, `CalculationError`, `CircularCell`, `BlankElement` (type only)
  - errors: `SPREADSHEET_ERRORS`, `SpreadsheetErrorCode`, `SpreadsheetError` (type only), `isSpreadsheetErrorValue`, `errorCodeOf`
- `@gui-chat-plugin/spreadsheet/engine/custom-functions` ← `src/engine/publicCustomFunctions.ts`
  - `loadCustomFunctions`, `calculateWith`, `CustomFunctions` (an opaque handle), `CustomFunctionSpec`, `CustomFunctionProblem`

Left out on purpose: the `SpreadsheetEngine` class (a stateful wrapper whose extra options nothing reads), the function
registry and `FunctionDefinition`/`FunctionContext` (the evaluator's working contract, which changes with most function
PRs), the text-rewriting passes, `extractCellReferences` (answers `Sheet2!A1` as this sheet's A1 and leaves out whole columns and rows) and
`parseRangeBounds` (mixes 0-based columns with 1-based rows). Adding a name later does not break anyone; removing one does.

## Decisions

- `src/engine/index.ts` stays the plugin's own wide barrel. Narrowing it would rewrite the imports of the many tests
  and plugin files that use it, most of which other open PRs are editing. The published entry is a separate file.
- Custom functions take an opaque `CustomFunctions` handle: the internal set carries `FunctionDefinition`s, which the
  public surface should not freeze. `calculateWith` finds the set behind the handle in a `WeakMap`.
- `src/core/workMeter.ts` moves to `src/engine/workMeter.ts` (byte-identical) and every import is updated, so the engine
  imports nothing outside `src/engine`.
- `src/core/functionList.ts` moves to `src/engine/functionList.ts`; the core path re-exports it so the plugin's and the
  shared guard tests' imports stay as they are.

## Stability guard

- `docs/engine.api.md`: every published name with its signature, then every type of the package's own those
  signatures reach, printed as a declaration file writes them (no bodies, no default values). Generated from the
  sources with the TypeScript compiler API (`tests/api/publicApiReport.ts`), no new dependency.
- `tests/api/test_engineApiReport.ts` fails when the sources and the file differ; `yarn api:report` rewrites it.
  The generator refuses a published function with an inferred type, so nothing reaches the surface unrecorded.

## Proof it stands alone

- `yarn test:dist` (after `yarn build`, in the PR checks job and the wide workflow), plain Node, no tsx:
  - imports both entries by package name (ESM and CommonJS), calculates a workbook, checks the runtime export list;
  - a workbook function loaded by the custom-functions entry is callable in the engine entry's calculation (one registry);
  - walks every chunk each built entry reaches: the engine loads no package at all, the custom-functions entry only QuickJS.
  - a consumer's TypeScript (bundler resolution) types every entry through `exports` with no error. The bundle is
    `dist/engineApi.js`: a `dist/engine.js` beside the `dist/engine/` declarations would capture `../engine` imports.
- A scratch project installs the packed tarball and imports `.`, `./core`, `./engine` and `./engine/custom-functions`.
