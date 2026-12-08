// The array formulas (Ctrl+Shift+Enter) a sheet is written to Excel with: each recorded range whose top-left
// cell holds a formula and whose other cells are blank, so Excel reads it as the array formula the engine
// answers. A range with a value written in it is blocked here, and is written as a dynamic-array formula. Pure.

import { arrayFormulaRanges, arrayRangeText, type ArrayFormulaRange } from "../engine/arrayFormulaRanges";
import { isEmptyCell } from "../engine/cellEmpty";
import { formulaIn } from "../core/workbookCells";

/** Whether every cell of `range` but its top-left one is blank in `stored`. */
function isRangeFree(stored: readonly (readonly unknown[])[], { row, col, rows, columns }: ArrayFormulaRange): boolean {
  const offsets = Array.from({ length: rows }, (_, dr) => Array.from({ length: columns }, (__, dc) => ({ dr, dc }))).flat();
  return offsets.every(({ dr, dc }) => (dr === 0 && dc === 0) || isEmptyCell(stored[row + dr]?.[col + dc]));
}

/** Each array formula written as one, by its top-left cell's `row,col` key, with its range as Excel writes it. */
export function writtenArrayRanges(stored: readonly (readonly unknown[])[], arrayFormulas: unknown): ReadonlyMap<string, string> {
  const written = [...arrayFormulaRanges(arrayFormulas)].filter(
    ([, range]) => formulaIn(stored[range.row]?.[range.col]) !== null && isRangeFree(stored, range),
  );
  return new Map(written.map(([key, range]) => [key, arrayRangeText(range)]));
}
