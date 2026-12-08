# Ctrl+Shift+Enter array formulas answer their range (#1203)

Part of #1114. Follows #1200, which gave legacy single-cell formulas Excel's `@`.

## Problem

An .xlsx array formula entered with Ctrl+Shift+Enter (CSE) is saved with SheetJS `F` (its range) and no
dynamic-array flag. Excel answers the whole range: the answer is fitted to it, never spilled past it, never
`#SPILL!`. The import keeps the formula at the top-left cell only, and the engine spills it as a dynamic
array, so `{=123}` over `C2:C5` answers `C2` only.

## Excel's rule (fitting an answer to the range)

For an answer of `r` rows and `c` columns over a range of `R` rows and `C` columns, cell `(i, j)` of the range:
- row: the answer's only row when `r` is one, row `i` when `i < r`, else `#N/A`;
- column: likewise with `c` and `j`;
- a single value is a one-by-one answer, so it fills the range.

## Design

- **Schema**: `arrayFormulas?: string[]` on a sheet, each an A1 range; the formula is in its top-left cell
  and the range's other cells are blank. Its own field, as `merges` is.
- **Engine** (`src/engine/arrayFormulaRanges.ts`, `src/engine/arrayFormulaFit.ts`, pure): the sheet's ranges
  by their top-left cell; an answer fitted to a range. The calculator fits an anchor's answer (a thrown
  error included) to its range before placing it, so the existing spill machinery writes it into exactly the
  range; the anchor is a spill candidate, so a read of a cell in the range calculates it first; an anchor is
  never refused room for its answer's own shape. A value written in another cell of the range blocks it
  (`#SPILL!`), as a dynamic array is blocked. An entry whose top-left cell holds no formula does nothing.
- **Import** (`xlsxWorkbook.ts`): every non-dynamic array formula kept as a formula records its `F` range,
  single cells included (Excel shows only the answer's first element there). The import note's sentence about
  legacy arrays kept at their top-left cell goes, with the report's count.
- **Download** (`xlsxCells.ts`): an anchor whose formula filled exactly its recorded range (the calculation's
  spill area) is written as a CSE array over the range (`F` the range, no `D`), so it reopens as the same array
  formula. A range blocked by a value or another table is written as before (a dynamic-array formula).
- **Rows and columns inserted or deleted** (`axisEdit.ts`, `arrayFormulaShift.ts`): a range moves with its
  cells; a change that would cut through one is refused, as Excel refuses to change part of an array; a delete
  covering a whole range removes it.
- **Editing a cell of the range** (decision, recorded on #680): editing the top-left cell's formula keeps it an
  array formula over the same range, as re-entering an array formula in Excel does. A value typed into
  another cell of the range shows `#SPILL!` at the top-left cell until it is cleared; Excel refuses that edit
  instead. No View change.

## Verification

- Unit tests for the fit (both directions, abnormal inputs, a generated property), the range reading, the
  shift, the engine (scalar, row, column, `#N/A`, thrown error, blocked, cross-sheet read, `C2#`), the import,
  the download and the round trip.
- Excel-saved workbooks (IronCalc fixtures, and formulon's Excel-saved files holding CSE formulas): each cell
  before and after; none newly disagreeing.
- Old vs new over generated sheets without array formulas: identical answers.
