// The arrow keys over merged blocks, as in Excel: stepping into a block selects its top-left cell, and stepping on leaves the
// block from its far edge. Built on nextShownCell (keyboardNav.ts), which skips hidden rows and columns. Pure.

import type { MergeBlock } from "../core/mergedCells";
import { nextShownCell, type CellPosition } from "./keyboardNav";

interface DrawnGrid {
  rows: number;
  cols: number;
}

type IsHidden = (cell: CellPosition) => boolean;

const blockAt = (blocks: readonly MergeBlock[], { row, col }: CellPosition): MergeBlock | undefined =>
  blocks.find((block) => row >= block.top && row <= block.bottom && col >= block.left && col <= block.right);

const indexesOf = (first: number, last: number): number[] => Array.from({ length: last - first + 1 }, (_, index) => first + index);

/** Whether the table draws the block: some cell of it is in a row and a column that show. */
const isDrawn = (block: MergeBlock, isHidden: IsHidden): boolean =>
  indexesOf(block.top, block.bottom).some((row) => indexesOf(block.left, block.right).some((col) => !isHidden({ row, col })));

/** Where an arrow key takes the cell editor from `from`, with `blocks` merged: as nextShownCell, but a block is passed over
 *  whole when no cell of it shows, the block the editor is in is passed over so the step leaves it from its far edge, and a cell
 *  landed on inside a block gives way to the block's top-left cell. */
export function nextCellPastMerges(key: string, from: CellPosition, grid: DrawnGrid, isHidden: IsHidden, blocks: readonly MergeBlock[]): CellPosition | null {
  const own = blockAt(blocks, from);
  const isPassedOver = (cell: CellPosition): boolean => {
    const block = blockAt(blocks, cell);
    return block === undefined ? isHidden(cell) : block === own || !isDrawn(block, isHidden);
  };
  const next = nextShownCell(key, from, grid, isPassedOver);
  const landed = next === null ? undefined : blockAt(blocks, next);
  return landed === undefined ? next : { row: landed.top, col: landed.left };
}
