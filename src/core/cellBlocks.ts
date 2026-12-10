// A set of cells of one sheet written as few rectangles: each column's cells in runs down the rows,
// then runs of the same rows in neighbouring columns joined side by side. Every cell lands in exactly
// one rectangle and no rectangle holds a cell not given. Rows and columns are 0-based. Pure.

/** A rectangle of cells, inclusive. */
export interface CellBlock {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

const readingOrder = (a: CellBlock, b: CellBlock): number => a.top - b.top || a.left - b.left;

/** One column's rows, in runs of consecutive rows. */
function rowRuns(rows: number[]): [number, number][] {
  return rows
    .toSorted((a, b) => a - b)
    .reduce<[number, number][]>((runs, row) => {
      const last = runs.at(-1);
      if (last !== undefined && row <= last[1] + 1) last[1] = Math.max(last[1], row);
      else runs.push([row, row]);
      return runs;
    }, []);
}

/** The cells grouped by column, each column's rows in runs. */
function columnRuns(cells: readonly { row: number; col: number }[]): CellBlock[] {
  const byColumn = new Map<number, number[]>();
  cells.forEach(({ row, col }) => {
    const rows = byColumn.get(col) ?? [];
    rows.push(row);
    byColumn.set(col, rows);
  });
  return [...byColumn.entries()]
    .toSorted(([a], [b]) => a - b)
    .flatMap(([col, rows]) => rowRuns(rows).map(([top, bottom]) => ({ top, bottom, left: col, right: col })));
}

/** Runs ordered by column, each joined onto the block just left of it holding the very same rows. */
function joinedSideways(runs: CellBlock[]): CellBlock[] {
  const open = new Map<string, CellBlock>();
  const blocks: CellBlock[] = [];
  runs.forEach((run) => {
    const key = `${run.top}:${run.bottom}`;
    const left = open.get(key);
    if (left !== undefined && left.right === run.left - 1) left.right = run.left;
    else {
      const block = { ...run };
      blocks.push(block);
      open.set(key, block);
    }
  });
  return blocks;
}

/** The cells as rectangles, in reading order of their top-left cells; a cell given twice counts once. */
export const cellBlocks = (cells: readonly { row: number; col: number }[]): CellBlock[] => joinedSideways(columnRuns(cells)).toSorted(readingOrder);

/** How many cells a rectangle holds. */
export const blockSize = (block: CellBlock): number => (block.bottom - block.top + 1) * (block.right - block.left + 1);
