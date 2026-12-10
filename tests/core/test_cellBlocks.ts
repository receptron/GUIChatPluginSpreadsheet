// Cells of a sheet written as few rectangles: by hand, and over generated sets, every cell in exactly
// one rectangle and no rectangle holding a cell not given. The generated run prints its seed; rerun
// one with CELL_BLOCKS_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { blockSize, cellBlocks } from "../../src/core/cellBlocks.js";
import { seededRandom } from "../engine/seededRandom.js";

const at = (row: number, col: number) => ({ row, col });

describe("cellBlocks", () => {
  it("gives nothing for no cells, and one cell as itself", () => {
    assert.deepEqual(cellBlocks([]), []);
    assert.deepEqual(cellBlocks([at(4, 2)]), [{ top: 4, bottom: 4, left: 2, right: 2 }]);
  });

  it("runs a column's consecutive rows together, and starts a new run past a gap", () => {
    assert.deepEqual(cellBlocks([at(0, 1), at(1, 1), at(3, 1)]), [
      { top: 0, bottom: 1, left: 1, right: 1 },
      { top: 3, bottom: 3, left: 1, right: 1 },
    ]);
  });

  it("joins neighbouring columns holding the same rows, in any order given, and counts a repeated cell once", () => {
    const cells = [at(2, 1), at(1, 0), at(2, 0), at(1, 1), at(1, 1)];
    assert.deepEqual(cellBlocks(cells), [{ top: 1, bottom: 2, left: 0, right: 1 }]);
  });

  it("keeps columns apart when their rows differ or a column between is empty", () => {
    assert.deepEqual(cellBlocks([at(0, 0), at(1, 0), at(0, 1), at(0, 3)]), [
      { top: 0, bottom: 1, left: 0, right: 0 },
      { top: 0, bottom: 0, left: 1, right: 1 },
      { top: 0, bottom: 0, left: 3, right: 3 },
    ]);
  });

  it("gives a rectangle's size", () => {
    assert.equal(blockSize({ top: 1, bottom: 3, left: 2, right: 3 }), 6);
    assert.equal(blockSize({ top: 0, bottom: 0, left: 0, right: 0 }), 1);
  });
});

const SEED = Number(process.env["CELL_BLOCKS_SEED"] ?? Date.now() % 1_000_000);
const CASES = 400;
const SPAN = 9;

describe(`cellBlocks over generated cell sets (seed ${SEED})`, () => {
  it(`covers every cell given exactly once and no other, over ${CASES} sets`, () => {
    console.log(`CELL_BLOCKS_SEED=${SEED}`);
    const random = seededRandom(SEED);
    Array.from({ length: CASES }, (_, k) => k).forEach((caseIndex) => {
      const density = random();
      const cells = Array.from({ length: SPAN * SPAN }, (_, k) => at(Math.floor(k / SPAN), k % SPAN)).filter(() => random() < density);
      const given = new Set(cells.map(({ row, col }) => `${row}:${col}`));
      const covered = cellBlocks(cells).flatMap(({ top, bottom, left, right }) =>
        Array.from(
          { length: (bottom - top + 1) * (right - left + 1) },
          (_, k) => `${top + Math.floor(k / (right - left + 1))}:${left + (k % (right - left + 1))}`,
        ),
      );
      const context = `case ${caseIndex} (seed ${SEED}): ${[...given].join(" ")}`;
      assert.equal(covered.length, new Set(covered).size, `${context}: a cell in two rectangles`);
      assert.deepEqual(new Set(covered), given, context);
    });
  });
});
