import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { unlockedCells } from "../../src/core/unlockedCells.js";
import { mayEditCell } from "../../src/core/editableCell.js";
import { seededRandom } from "../engine/seededRandom.js";

const SEED = 61106;
const CASES = 200;
const GRID = 6;
const SMALL_CAP = 5;
const SECOND_MS = 1000;

describe("unlockedCells", () => {
  it("lists each unlocked cell once, row by row in range order", () => {
    const listed = unlockedCells({
      unlocked: [
        { top: 0, left: 0, bottom: 1, right: 1 },
        { top: 1, left: 1, bottom: 1, right: 2 },
      ],
    });
    assert.deepEqual(listed, {
      cells: [
        { row: 0, col: 0 },
        { row: 0, col: 1 },
        { row: 1, col: 0 },
        { row: 1, col: 1 },
        { row: 1, col: 2 },
      ],
      cut: false,
    });
    assert.deepEqual(unlockedCells({ unlocked: [] }), { cells: [], cut: false });
  });

  it("stops at the cap and says so, but not when the cap is met exactly or only repeats remain", () => {
    const area = { top: 0, left: 0, bottom: 0, right: SMALL_CAP - 1 };
    assert.deepEqual(unlockedCells({ unlocked: [area] }, SMALL_CAP).cut, false);
    assert.deepEqual(unlockedCells({ unlocked: [area, area] }, SMALL_CAP).cut, false);
    const over = unlockedCells({ unlocked: [{ ...area, right: SMALL_CAP }] }, SMALL_CAP);
    assert.equal(over.cells.length, SMALL_CAP);
    assert.equal(over.cut, true);
    const sheetWide = unlockedCells({ unlocked: [{ top: 0, left: 0, bottom: 1_048_575, right: 16_383 }] });
    assert.equal(sheetWide.cut, true);
  });

  it("stops looking through ranges that only repeat listed cells, and says the listing may be short", () => {
    const listedArea = { top: 0, left: 0, bottom: 0, right: SMALL_CAP - 1 };
    const repeats = Array.from({ length: 100 }, () => listedArea);
    const started = Date.now();
    const repeated = unlockedCells({ unlocked: [listedArea, ...repeats] }, SMALL_CAP);
    assert.equal(repeated.cells.length, SMALL_CAP);
    assert.equal(repeated.cut, true);
    const huge = { top: 0, left: 0, bottom: 1_048_575, right: 16_383 };
    const capped = unlockedCells({ unlocked: [{ top: 0, left: 0, bottom: SMALL_CAP - 1, right: 0 }, ...Array.from({ length: 1000 }, () => huge)] }, SMALL_CAP);
    assert.equal(capped.cut, true);
    assert.ok(Date.now() - started < SECOND_MS, "bounded work");
  });

  it("lists exactly the cells the edit rule unlocks, over generated ranges", () => {
    const random = seededRandom(SEED);
    const corner = () => Math.floor(random() * GRID);
    Array.from({ length: CASES }, () => {
      const unlocked = Array.from({ length: Math.floor(random() * 4) }, () => {
        const [a, b, c, d] = [corner(), corner(), corner(), corner()];
        return { top: Math.min(a, b), bottom: Math.max(a, b), left: Math.min(c, d), right: Math.max(c, d) };
      });
      return { unlocked };
    }).forEach((protection) => {
      const listed = unlockedCells(protection);
      const keys = listed.cells.map(({ row, col }) => `${row},${col}`);
      const expected = Array.from({ length: GRID * GRID }, (_, index) => ({ row: Math.floor(index / GRID), col: index % GRID })).filter(({ row, col }) =>
        mayEditCell(protection, row, col),
      );
      assert.equal(new Set(keys).size, keys.length, `seed ${SEED}: repeated cell`);
      assert.deepEqual(new Set(keys), new Set(expected.map(({ row, col }) => `${row},${col}`)), `seed ${SEED}: ${JSON.stringify(protection)}`);
      assert.equal(listed.cut, false);
    });
  });
});
