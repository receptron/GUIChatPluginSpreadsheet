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
  rows: ReadonlySet<number>;
  columns: ReadonlySet<number>;
}

export const NOTHING_HIDDEN: HiddenAxes = { rows: new Set(), columns: new Set() };

const blockAt = (blocks: readonly MergeBlock[], { row, col }: CellPosition): MergeBlock | undefined =>
  blocks.find((block) => row >= block.top && row <= block.bottom && col >= block.left && col <= block.right);

const indexesFrom = (first: number, last: number): number[] => Array.from({ length: Math.max(0, last - first + 1) }, (_, offset) => first + offset);

/** Whether some index from `first` to `last`, cut to the `count` the grid has, is not `hidden`. A span longer than the hidden
 *  indexes are many must hold a shown one, so a long block costs no more than the hidden indexes. */
function showsAny(first: number, last: number, count: number, hidden: ReadonlySet<number>): boolean {
  const end = Math.min(last, count - 1);
  if (end - first + 1 > hidden.size) return true;
  return indexesFrom(first, end).some((index) => !hidden.has(index));
}

/** Whether the table draws the block: one of its rows and one of its columns on the grid show. */
const isDrawn = (block: MergeBlock, grid: DrawnGrid, hidden: HiddenAxes): boolean =>
  showsAny(block.top, block.bottom, grid.rows, hidden.rows) && showsAny(block.left, block.right, grid.cols, hidden.columns);

const SIDEWAYS_KEYS: ReadonlySet<string> = new Set(["ArrowLeft", "ArrowRight"]);

/** A block's span along a line: its first and last position on it. */
interface Span {
  first: number;
  last: number;
  block: MergeBlock;
}

/** The span holding `index` among `spans` sorted by start and not overlapping, found by halving. */
function spanAt(spans: readonly Span[], index: number, low = 0, high = spans.length - 1): MergeBlock | undefined {
  if (low > high) return undefined;
  const middle = Math.floor((low + high) / 2);
  const span = spans[middle];
  if (span === undefined) return undefined;
  if (index < span.first) return spanAt(spans, index, low, middle - 1);
  return index > span.last ? spanAt(spans, index, middle + 1, high) : span.block;
}

/** The block at a position along the line an arrow key walks from `from` (its row sideways, its column otherwise). Only the
 *  blocks crossing that line are kept, sorted, so a step's lookups cost no more than the blocks on it. */
function blockAlong(key: string, from: CellPosition, blocks: readonly MergeBlock[]): (cell: CellPosition) => MergeBlock | undefined {
  const sideways = SIDEWAYS_KEYS.has(key);
  const spans = blocks
    .filter((block) => (sideways ? from.row >= block.top && from.row <= block.bottom : from.col >= block.left && from.col <= block.right))
    .map((block): Span => (sideways ? { first: block.left, last: block.right, block } : { first: block.top, last: block.bottom, block }))
    .sort((one, other) => one.first - other.first);
  return (cell) => spanAt(spans, sideways ? cell.col : cell.row);
}

/** Where an arrow key takes the cell editor from `from`, with `blocks` merged: as nextShownCell, but a block is passed over
 *  whole when the table does not draw it, the block the editor is in is passed over so the step leaves it from its far edge,
 *  and a cell landed on inside a block gives way to the block's top-left cell. */
export function nextCellPastMerges(key: string, from: CellPosition, grid: DrawnGrid, hidden: HiddenAxes, blocks: readonly MergeBlock[]): CellPosition | null {
  const own = blockAt(blocks, from);
  // The step walks one row or column: its blocks are found along it, and each one's rows and columns are looked at once.
  const blockOn = blockAlong(key, from, blocks);
  const drawn = new Map<MergeBlock, boolean>();
  const isDrawnOnce = (block: MergeBlock): boolean => drawn.get(block) ?? drawn.set(block, isDrawn(block, grid, hidden)).get(block) === true;
  const isPassedOver = (cell: CellPosition): boolean => {
    const block = blockOn(cell);
    if (block === undefined) return hidden.rows.has(cell.row) || hidden.columns.has(cell.col);
    return block === own || !isDrawnOnce(block);
  };
  const next = nextShownCell(key, from, grid, isPassedOver);
  const landed = next === null ? undefined : blockOn(next);
  return landed === undefined ? next : { row: landed.top, col: landed.left };
}
