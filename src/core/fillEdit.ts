// The cells a fill edit writes, as Excel's Fill Down / Fill Right and Copy → Paste over a larger selection
// write them: the `from` block repeated across `range` from its top-left cell, each cell copied as the
// View's fill copies one (value, format and style; a formula's relative references moved by the distance,
// `$` parts kept). Rows and columns are 0-based. Pure.

import { copiedCell, effectiveWrites, type CellWrite } from "../vue/cellBlocks";
import { blockSize, type CellBlock } from "./cellBlocks";
import type { StorableCell } from "./types";

/** The most cells one fill writes; past it, a formula belongs in one spilled array formula. */
export const FILL_CELLS_LIMIT = 100_000;

const heightOf = (block: CellBlock): number => block.bottom - block.top + 1;
const widthOf = (block: CellBlock): number => block.right - block.left + 1;

/** Why `from` cannot fill `range`, or null: `range` must hold the block a whole number of times each way. */
export function fillProblem(from: CellBlock, range: CellBlock): string | null {
  const [height, width] = [heightOf(from), widthOf(from)];
  if (heightOf(range) % height !== 0 || widthOf(range) % width !== 0)
    return `"range" is ${heightOf(range)} row(s) by ${widthOf(range)} column(s), not a whole number of the ${height} by ${width} "from" block each way`;
  if (blockSize(range) > FILL_CELLS_LIMIT) return `"range" holds ${blockSize(range)} cells, more than the ${FILL_CELLS_LIMIT} a fill writes`;
  return null;
}

const spanOf = (first: number, last: number): number[] => Array.from({ length: last - first + 1 }, (_, offset) => first + offset);

/** Where in `from` the cell of `range` at `row`, `col` copies. */
const sourceOf = (from: CellBlock, range: CellBlock, row: number, col: number): { row: number; col: number } => ({
  row: from.top + ((row - range.top) % heightOf(from)),
  col: from.left + ((col - range.left) % widthOf(from)),
});

/** What the fill reads and where it writes; `sameSheet` when `from` and `range` are on one sheet. */
export interface FillPlan {
  from: CellBlock;
  range: CellBlock;
  sameSheet: boolean;
  source: readonly (readonly StorableCell[])[];
  target: readonly (readonly StorableCell[])[];
}

/** The writes the fill makes, every source read before any is written; a cell that is its own source, or an empty cell
 *  copied where nothing is stored, is left out. */
export function filledCells({ from, range, sameSheet, source, target }: FillPlan): CellWrite[] {
  const writes = spanOf(range.top, range.bottom).flatMap((row) =>
    spanOf(range.left, range.right).flatMap((col) => {
      const at = sourceOf(from, range, row, col);
      if (sameSheet && at.row === row && at.col === col) return [];
      return [{ row, col, cell: copiedCell(source[at.row]?.[at.col], { rows: row - at.row, cols: col - at.col }) }];
    }),
  );
  return effectiveWrites(target, writes);
}
