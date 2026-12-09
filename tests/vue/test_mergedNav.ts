import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { NOTHING_HIDDEN, gridWithBlocks, nextCellPastMerges, type HiddenAxes } from "../../src/vue/mergedNav.ts";
import { nextShownCell, type CellPosition } from "../../src/vue/keyboardNav.ts";
import type { MergeBlock } from "../../src/core/mergedCells.ts";
import { seededRandom, type Random } from "../engine/seededRandom.ts";

const GRID = { rows: 6, cols: 5 };
const nothingHidden = NOTHING_HIDDEN;
const hiding = (rows: readonly number[], cols: readonly number[]): HiddenAxes => ({ rows: new Set(rows), columns: new Set(cols) });
const cellHidden =
  (hidden: HiddenAxes) =>
  ({ row, col }: CellPosition): boolean =>
    hidden.rows.has(row) || hidden.columns.has(col);
const block = (top: number, left: number, bottom: number, right: number): MergeBlock => ({ top, left, bottom, right });
const at = (row: number, col: number): CellPosition => ({ row, col });

describe("nextCellPastMerges", () => {
  it("steps into a block at its top-left cell, from either side", () => {
    const blocks = [block(0, 0, 1, 1)];
    assert.deepEqual(nextCellPastMerges("ArrowLeft", at(0, 2), GRID, nothingHidden, blocks), at(0, 0));
    assert.deepEqual(nextCellPastMerges("ArrowLeft", at(1, 2), GRID, nothingHidden, blocks), at(0, 0));
    assert.deepEqual(nextCellPastMerges("ArrowUp", at(2, 1), GRID, nothingHidden, blocks), at(0, 0));
    assert.deepEqual(nextCellPastMerges("ArrowDown", at(0, 3), GRID, nothingHidden, [block(1, 2, 3, 4)]), at(1, 2));
  });

  it("leaves a block from its far edge, in the top-left cell's row or column", () => {
    const blocks = [block(1, 1, 2, 3)];
    assert.deepEqual(nextCellPastMerges("ArrowRight", at(1, 1), GRID, nothingHidden, blocks), at(1, 4));
    assert.deepEqual(nextCellPastMerges("ArrowDown", at(1, 1), GRID, nothingHidden, blocks), at(3, 1));
    assert.deepEqual(nextCellPastMerges("ArrowLeft", at(1, 1), GRID, nothingHidden, blocks), at(1, 0));
    assert.deepEqual(nextCellPastMerges("ArrowUp", at(1, 1), GRID, nothingHidden, blocks), at(0, 1));
  });

  it("goes from one block straight into the next", () => {
    assert.deepEqual(nextCellPastMerges("ArrowRight", at(0, 0), GRID, nothingHidden, [block(0, 0, 0, 1), block(0, 2, 1, 3)]), at(0, 2));
  });

  it("stays on the block at the grid's top or left edge, and goes nowhere past its bottom or right", () => {
    const blocks = [block(0, 3, 1, 4)];
    assert.deepEqual(nextCellPastMerges("ArrowUp", at(0, 3), GRID, nothingHidden, blocks), at(0, 3));
    assert.equal(nextCellPastMerges("ArrowRight", at(0, 3), GRID, nothingHidden, blocks), null);
    assert.deepEqual(nextCellPastMerges("ArrowLeft", at(0, 0), GRID, nothingHidden, [block(0, 0, 0, 1)]), at(0, 0));
    assert.equal(nextCellPastMerges("ArrowDown", at(4, 0), GRID, nothingHidden, [block(4, 0, 5, 0)]), null);
  });

  it("lands on a block whose top-left cell is hidden while another of its cells shows", () => {
    assert.deepEqual(nextCellPastMerges("ArrowLeft", at(0, 2), GRID, hiding([], [0]), [block(0, 0, 0, 1)]), at(0, 0));
  });

  it("passes over a block none of whose cells show", () => {
    assert.equal(nextCellPastMerges("ArrowRight", at(0, 0), { rows: 1, cols: 3 }, hiding([0], []), [block(0, 1, 1, 2)]), null);
    assert.equal(nextCellPastMerges("ArrowRight", at(0, 0), { rows: 1, cols: 3 }, hiding([], [1, 2]), [block(0, 1, 0, 4)]), null);
    assert.deepEqual(nextCellPastMerges("ArrowDown", at(0, 0), GRID, hiding([1, 2], []), [block(1, 0, 2, 1)]), at(3, 0));
    assert.deepEqual(nextCellPastMerges("ArrowRight", at(0, 0), GRID, hiding([], [1, 2]), [block(0, 1, 0, 2)]), at(0, 3));
  });

  it("judges a large block by its rows and columns, not cell by cell", () => {
    const EXCEL_LAST_ROW = 1_048_575;
    const EXCEL_LAST_COLUMN = 16_383;
    const huge = block(1, 0, EXCEL_LAST_ROW, EXCEL_LAST_COLUMN);
    const grid = { rows: 3, cols: 3 };
    assert.equal(nextCellPastMerges("ArrowDown", at(0, 0), grid, hiding([1, 2], []), [huge]), null);
    assert.deepEqual(nextCellPastMerges("ArrowDown", at(0, 1), grid, nothingHidden, [huge]), at(1, 0));
  });

  it("judges a block taller than the hidden rows without looking at its rows", () => {
    const ROWS = 1_048_576;
    const counter = { lookups: 0 };
    class CountedSet extends Set<number> {
      override has(value: number): boolean {
        counter.lookups += 1;
        return super.has(value);
      }
    }
    const HIDDEN_ROWS = 100;
    const hidden: HiddenAxes = { rows: new CountedSet(Array.from({ length: HIDDEN_ROWS }, (_, row) => row)), columns: new CountedSet() };
    assert.deepEqual(nextCellPastMerges("ArrowRight", at(0, 0), { rows: ROWS, cols: 2 }, hidden, [block(0, 1, ROWS - 1, 1)]), at(0, 1));
    assert.ok(counter.lookups <= 4, `set lookups: ${counter.lookups}`);
  });

  it("sorts the hidden rows once per press, however many tall blocks the step passes", () => {
    const HIDDEN_ROWS = 10_000;
    const BLOCKS = 100;
    const counter = { enumerations: 0 };
    class CountedSet extends Set<number> {
      override [Symbol.iterator](): SetIterator<number> {
        counter.enumerations += 1;
        return super[Symbol.iterator]();
      }
    }
    const hidden: HiddenAxes = { rows: new CountedSet(Array.from({ length: HIDDEN_ROWS }, (_, row) => row + 1)), columns: new Set() };
    const tallBlocks = Array.from({ length: BLOCKS }, (_, index) => block(1, index * 2 + 1, HIDDEN_ROWS, index * 2 + 2));
    const grid = { rows: HIDDEN_ROWS + 1, cols: BLOCKS * 2 + 1 };
    assert.equal(nextCellPastMerges("ArrowRight", at(1, 0), grid, hidden, tallBlocks), null);
    assert.ok(counter.enumerations <= 1, `hidden rows enumerated: ${counter.enumerations}`);
  });

  it("finds the blocks on the step's line once, however many blocks the sheet has", () => {
    const COLS = 600;
    const BLOCKS = 200;
    const counter = { reads: 0 };
    const counted = (top: number): MergeBlock => ({
      get top() {
        counter.reads += 1;
        return top;
      },
      bottom: top + 1,
      left: 0,
      right: 1,
    });
    const blocks = Array.from({ length: BLOCKS }, (_, index) => counted(index * 2 + 2));
    const hiddenColumns = hiding(
      [],
      Array.from({ length: COLS - 2 }, (_, index) => index + 1),
    );
    assert.deepEqual(nextCellPastMerges("ArrowRight", at(0, 0), { rows: BLOCKS * 2 + 4, cols: COLS }, hiddenColumns, blocks), at(0, COLS - 1));
    assert.ok(counter.reads <= 2 * BLOCKS, `block reads: ${counter.reads}`);
  });

  it("reaches a block past the data's end on the grid the table draws", () => {
    const blocks = [block(0, 1, 2, 2)];
    const drawn = gridWithBlocks({ rows: 1, cols: 1 }, blocks);
    assert.deepEqual(drawn, { rows: 3, cols: 3 });
    assert.deepEqual(nextCellPastMerges("ArrowRight", at(0, 0), drawn, nothingHidden, blocks), at(0, 1));
    assert.deepEqual(gridWithBlocks(GRID, []), GRID);
    assert.deepEqual(gridWithBlocks(GRID, [block(0, 0, 1, 1)]), GRID);
  });

  it("answers null for other keys", () => {
    assert.equal(nextCellPastMerges("Enter", at(0, 0), GRID, nothingHidden, [block(0, 0, 1, 1)]), null);
  });
});

describe("nextCellPastMerges (generated)", () => {
  const SEED = 1299;
  const CASES = 3000;
  const KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
  const pick = (random: Random, count: number): number[] => Array.from({ length: count }, (_, index) => index).filter(() => random() < 0.25);
  const blockOf = (blocks: readonly MergeBlock[], { row, col }: CellPosition): MergeBlock | undefined =>
    blocks.find((each) => row >= each.top && row <= each.bottom && col >= each.left && col <= each.right);

  /** Disjoint blocks, as a sheet's merges are. */
  function generatedBlocks(random: Random): MergeBlock[] {
    return Array.from({ length: Math.floor(random() * 4) }, () => {
      const top = Math.floor(random() * GRID.rows);
      const left = Math.floor(random() * GRID.cols);
      return block(top, left, Math.min(GRID.rows - 1, top + Math.floor(random() * 3)), Math.min(GRID.cols - 1, left + Math.floor(random() * 3)));
    }).reduce<MergeBlock[]>((kept, next) => {
      const overlaps = kept.some((each) => next.top <= each.bottom && each.top <= next.bottom && next.left <= each.right && each.left <= next.right);
      return overlaps || (next.top === next.bottom && next.left === next.right) ? kept : [...kept, next];
    }, []);
  }

  it("with no blocks, moves exactly as nextShownCell", () => {
    const random = seededRandom(SEED);
    Array.from({ length: CASES }, (_, caseIndex) => {
      const hidden = hiding(pick(random, GRID.rows), pick(random, GRID.cols));
      const from = at(Math.floor(random() * GRID.rows), Math.floor(random() * GRID.cols));
      const key = KEYS[Math.floor(random() * KEYS.length)] ?? "ArrowUp";
      assert.deepEqual(nextCellPastMerges(key, from, GRID, hidden, []), nextShownCell(key, from, GRID, cellHidden(hidden)), `seed ${SEED} case ${caseIndex}`);
    });
  });

  it("lands only on a block's top-left cell, never back in the block it left, and only on what the table draws", () => {
    const random = seededRandom(SEED + 1);
    Array.from({ length: CASES }, (_, caseIndex) => {
      const blocks = generatedBlocks(random);
      const hidden = hiding(pick(random, GRID.rows), pick(random, GRID.cols));
      const free = Array.from({ length: GRID.rows * GRID.cols }, (__, index) => at(Math.floor(index / GRID.cols), index % GRID.cols)).filter((cell) => {
        const own = blockOf(blocks, cell);
        return own === undefined || (own.top === cell.row && own.left === cell.col);
      });
      const from = free[Math.floor(random() * free.length)] ?? at(0, 0);
      const key = KEYS[Math.floor(random() * KEYS.length)] ?? "ArrowUp";
      const next = nextCellPastMerges(key, from, GRID, hidden, blocks);
      const label = `seed ${SEED + 1} case ${caseIndex} ${key} ${JSON.stringify({ from, blocks })}`;
      if (next === null) return;
      const landed = blockOf(blocks, next);
      const leftBlock = blockOf(blocks, from);
      if (landed !== undefined) assert.deepEqual(next, at(landed.top, landed.left), label);
      if (landed !== undefined && landed === leftBlock) assert.deepEqual(next, from, label);
      if (landed === undefined && !(next.row === from.row && next.col === from.col)) assert.equal(cellHidden(hidden)(next), false, label);
    });
  });
});
