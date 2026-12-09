# Widen src types to the cells and nulls the engine already reads (#1324)

Part of #1318 (type-check `tests/`), which needs these before its test fixes can keep every case.

## Problem

Type-checking `tests/` shows src signatures narrower than what the code reads and handles on purpose. Tests
feed those values deliberately (a sheet written with plain values, `IF(EMPTY,...)`, `null` among a range's
cells), so without widening the types the only way to a clean check would be cutting test cases.

## Change

- `SourceCell` in `src/engine/types.ts`: a cell, a cell holding no value, a plain value, or null.
  `SheetData.data` is `SourceCell[][]`, and the readers that take a sheet's rows (`rangeReading`,
  `sheetCellReads`, `sheetEvaluation`) take it too.
- `withCellValue` (`src/engine/sourceCell.ts`) replaces a cell's value keeping its other parts; a plain value
  or a blank becomes a cell of the value alone. `dataTableFill`, `partValues`, `whatIfValues` and
  `cellsWithTablesWritten` use it in place of `{ ...cell, v }`.
- `calculateWorkbook` takes `calculateSheet`'s options, which it passes on (`skipFormatting`).
- `CsvSource` lists the reading options `csvOptions.ts` reads.
- `null` admitted where the code already handles it: `joinedReadings`, `weightedPairs`, `isRangeNumber`,
  `sheetNumberOfValue`, `typedValue`, `csvValueText`, `SheetForExport.values`, `isRefusal`,
  `ExactMatchIndex.position`, `isIndexableCell`, and the choice chain (`Evaluate`, `ReadArgument`,
  `logicalOf`, `isSwitchMatch`, `decidesNothing`, `writtenValue`). Two places spell the null out so the types
  hold: `chooseOutcome` reads a blank index as 0 and `iferrorOutcome` treats null as nothing to keep, which
  is what both answered before.

## Verification

- Emitted JavaScript compared file by file (esbuild, old vs new): every changed file except the ones using
  `withCellValue`, `choiceOutcome.ts` and `sourceCell.ts` emits identical code.
- Old code copied verbatim, run beside the new over generated inputs: the cell replacement (fields the engine
  reads, and whole sheets through `calculateSheet`), `cellsWithTablesWritten`, and `CHOICE_OUTCOMES` with
  null and undefined reads.
- Kept as tests: `tests/engine/test_sourceCell.ts` and `tests/engine/test_blankDecidingValue.ts`.
