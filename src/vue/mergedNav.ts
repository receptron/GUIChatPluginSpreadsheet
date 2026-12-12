// The arrow keys over merged blocks, as in Excel: stepping into a block selects its top-left cell, and stepping on leaves the
// block from its far edge. Built on nextShownCell (keyboardNav.ts), which skips hidden rows and columns. Pure.

import type { MergeBlock } from "../core/mergedCells";
import { nextShownCell, type CellPosition } from "./keyboardNav";

interface DrawnGrid {
  rows: number;
  cols: number;
}

/** The grid the table draws for data of `dataGrid`'s size: grown to hold every merged block, as the drawn range is grown
 *  (worksheetMerges.ts), so a block past the data's end is reached too. */
export const gridWithBlocks = (dataGrid: DrawnGrid, blocks: readonly MergeBlock[]): DrawnGrid =>
  blocks.reduce((grid, block) => ({ rows: Math.max(grid.rows, block.bottom + 1), cols: Math.max(grid.cols, block.right + 1) }), dataGrid);

/** The rows and the columns the table leaves out. */
export interface HiddenAxes {
  rows: ReadonlySet<number>;
  columns: ReadonlySet<number>;
}

export const NOTHING_HIDDEN: HiddenAxes = { rows: new Set(), columns: new Set() };

const blockAt = (blocks: readonly MergeBlock[], { row, col }: CellPosition): MergeBlock | undefined =>
  blocks.find((block) => row >= block.top && row <= block.bottom && col >= block.left && col <= block.right);

/** How many of `sorted` are below `bound`, found by halving. */
function countBelow(sorted: readonly number[], bound: number, low = 0, high = sorted.length): number {
  if (low >= high) return low;
  const middle = Math.floor((low + high) / 2);
  return (sorted[middle] ?? bound) < bound ? countBelow(sorted, bound, middle + 1, high) : countBelow(sorted, bound, low, middle);
}

/** Whether some index from `first` to `last`, cut to the `count` the grid has, is not hidden: fewer of them are among
 *  `sortedHidden` than the span holds. */
function showsAny(first: number, last: number, count: number, sortedHidden: readonly number[]): boolean {
  const end = Math.min(last, count - 1);
  return end >= first && countBelow(sortedHidden, end + 1) - countBelow(sortedHidden, first) < end - first + 1;
}

/** `compute`'s answer, worked out the first time it is asked for. */
function once<T>(compute: () => T): () => T {
  const cache = new Map<"value", T>();
  return () => {
    const cached = cache.get("value");
    if (cached !== undefined) return cached;
    const value = compute();
    cache.set("value", value);
    return value;
  };
}

/** The hidden rows and columns in order, each sorted at most once per key press and only when a block is judged. */
interface SortedHidden {
  rows: () => readonly number[];
  columns: () => readonly number[];
}

const sortedOnce = (hidden: ReadonlySet<number>): (() => readonly number[]) => once(() => [...hidden].toSorted((one, other) => one - other));

/** Whether the table draws the block: one of its rows and one of its columns on the grid show. */
const isDrawn = (block: MergeBlock, grid: DrawnGrid, sorted: SortedHidden): boolean =>
  showsAny(block.top, block.bottom, grid.rows, sorted.rows()) && showsAny(block.left, block.right, grid.cols, sorted.columns());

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
    .toSorted((one, other) => one.first - other.first);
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
  const sorted: SortedHidden = { rows: sortedOnce(hidden.rows), columns: sortedOnce(hidden.columns) };
  const isDrawnOnce = (block: MergeBlock): boolean => drawn.get(block) ?? drawn.set(block, isDrawn(block, grid, sorted)).get(block) === true;
  const isPassedOver = (cell: CellPosition): boolean => {
    const block = blockOn(cell);
    if (block === undefined) return hidden.rows.has(cell.row) || hidden.columns.has(cell.col);
    return block === own || !isDrawnOnce(block);
  };
  const next = nextShownCell(key, from, grid, isPassedOver);
  const landed = next === null ? undefined : blockOn(next);
  return landed === undefined ? next : { row: landed.top, col: landed.left };
}
