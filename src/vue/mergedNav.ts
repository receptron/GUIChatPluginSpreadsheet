// The arrow keys over merged blocks, as in Excel: stepping into a block selects its top-left cell, and stepping on leaves the
// block from its far edge. Built on nextShownCell (keyboardNav.ts), which skips hidden rows and columns. Pure.

import type { MergeBlock } from "../core/mergedCells";
import { nextShownCell, type CellPosition } from "./keyboardNav";

interface DrawnGrid {
  rows: number;
  cols: number;
}

/** The rows and the columns the table leaves out. */
export interface HiddenAxes {
  isRowHidden: (row: number) => boolean;
  isColumnHidden: (col: number) => boolean;
}

export const NOTHING_HIDDEN: HiddenAxes = { isRowHidden: () => false, isColumnHidden: () => false };

const blockAt = (blocks: readonly MergeBlock[], { row, col }: CellPosition): MergeBlock | undefined =>
  blocks.find((block) => row >= block.top && row <= block.bottom && col >= block.left && col <= block.right);

const indexesFrom = (first: number, last: number): number[] => Array.from({ length: Math.max(0, last - first + 1) }, (_, offset) => first + offset);

/** Whether some index from `first` to `last`, cut to the `count` the grid has, is not hidden. */
const showsAny = (first: number, last: number, count: number, isHidden: (index: number) => boolean): boolean =>
  indexesFrom(first, Math.min(last, count - 1)).some((index) => !isHidden(index));

/** Whether the table draws the block: one of its rows and one of its columns on the grid show. */
const isDrawn = (block: MergeBlock, grid: DrawnGrid, hidden: HiddenAxes): boolean =>
  showsAny(block.top, block.bottom, grid.rows, hidden.isRowHidden) && showsAny(block.left, block.right, grid.cols, hidden.isColumnHidden);

const SIDEWAYS_KEYS: ReadonlySet<string> = new Set(["ArrowLeft", "ArrowRight"]);

/** The blocks crossing the line an arrow key walks from `from` (its row sideways, its column otherwise), by position along
 *  it on the grid. Blocks do not overlap, so each position holds one at most. */
function blocksAlong(key: string, from: CellPosition, grid: DrawnGrid, blocks: readonly MergeBlock[]): ReadonlyMap<number, MergeBlock> {
  const sideways = SIDEWAYS_KEYS.has(key);
  const crossing = blocks.filter((block) => (sideways ? from.row >= block.top && from.row <= block.bottom : from.col >= block.left && from.col <= block.right));
  const span = (block: MergeBlock): number[] =>
    sideways ? indexesFrom(block.left, Math.min(block.right, grid.cols - 1)) : indexesFrom(block.top, Math.min(block.bottom, grid.rows - 1));
  return new Map(crossing.flatMap((block) => span(block).map((index): [number, MergeBlock] => [index, block])));
}

/** Where an arrow key takes the cell editor from `from`, with `blocks` merged: as nextShownCell, but a block is passed over
 *  whole when the table does not draw it, the block the editor is in is passed over so the step leaves it from its far edge,
 *  and a cell landed on inside a block gives way to the block's top-left cell. */
export function nextCellPastMerges(key: string, from: CellPosition, grid: DrawnGrid, hidden: HiddenAxes, blocks: readonly MergeBlock[]): CellPosition | null {
  const own = blockAt(blocks, from);
  // The step walks one row or column: its blocks are found by position, and each one's rows and columns are looked at once.
  const along = blocksAlong(key, from, grid, blocks);
  const blockOn = (cell: CellPosition): MergeBlock | undefined => along.get(SIDEWAYS_KEYS.has(key) ? cell.col : cell.row);
  const drawn = new Map<MergeBlock, boolean>();
  const isDrawnOnce = (block: MergeBlock): boolean => drawn.get(block) ?? drawn.set(block, isDrawn(block, grid, hidden)).get(block) === true;
  const isPassedOver = (cell: CellPosition): boolean => {
    const block = blockOn(cell);
    if (block === undefined) return hidden.isRowHidden(cell.row) || hidden.isColumnHidden(cell.col);
    return block === own || !isDrawnOnce(block);
  };
  const next = nextShownCell(key, from, grid, isPassedOver);
  const landed = next === null ? undefined : blockOn(next);
  return landed === undefined ? next : { row: landed.top, col: landed.left };
}
