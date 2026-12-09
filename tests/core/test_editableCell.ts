// The View's edit rule: a cell may be edited unless its sheet is protected and no unlocked range holds it.
// Checked against a grid painted cell by cell from the same ranges, over generated protections.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mayEditCell } from "../../src/core/editableCell.js";
import type { RuleArea } from "../../src/core/conditionalFormat.js";
import type { SheetProtection } from "../../src/core/sheetProtection.js";
import { seededRandom, type Random } from "../engine/seededRandom.js";

const GRID = 8;
const CASES = 300;
const SEED = 1106;
const MAX_AREAS = 4;

const coordinate = (random: Random): number => Math.floor(random() * GRID);

function areaOf(random: Random): RuleArea {
  const [rowA, rowB, colA, colB] = [coordinate(random), coordinate(random), coordinate(random), coordinate(random)];
  return { top: Math.min(rowA, rowB), bottom: Math.max(rowA, rowB), left: Math.min(colA, colB), right: Math.max(colA, colB) };
}

const protectionOf = (random: Random): SheetProtection => ({ unlocked: Array.from({ length: Math.floor(random() * (MAX_AREAS + 1)) }, () => areaOf(random)) });

/** The cells `protection` unlocks, painted one by one. */
function painted(protection: SheetProtection): Set<string> {
  const cells = new Set<string>();
  protection.unlocked.forEach((area) =>
    Array.from({ length: area.bottom - area.top + 1 }, (_, r) =>
      Array.from({ length: area.right - area.left + 1 }, (__, c) => cells.add(`${area.top + r},${area.left + c}`)),
    ),
  );
  return cells;
}

const everyPlace = Array.from({ length: GRID * GRID }, (_, index) => ({ row: Math.floor(index / GRID), col: index % GRID }));

describe("mayEditCell", () => {
  it("lets every cell of an unprotected sheet be edited", () => {
    everyPlace.forEach(({ row, col }) => assert.equal(mayEditCell(null, row, col), true));
  });

  it("locks every cell of a sheet protected with nothing unlocked", () => {
    everyPlace.forEach(({ row, col }) => assert.equal(mayEditCell({ unlocked: [] }, row, col), false));
  });

  it("unlocks exactly the cells some unlocked range holds, edges included", () => {
    const random = seededRandom(SEED);
    Array.from({ length: CASES }, () => protectionOf(random)).forEach((protection) => {
      const unlocked = painted(protection);
      everyPlace.forEach(({ row, col }) =>
        assert.equal(mayEditCell(protection, row, col), unlocked.has(`${row},${col}`), `seed ${SEED}: ${JSON.stringify(protection)} at ${row},${col}`),
      );
    });
  });

  it("keeps a place off the sheet or not a whole number locked", () => {
    const protection = { unlocked: [{ top: 0, left: 0, bottom: 2, right: 2 }] };
    [
      [-1, 0],
      [0, -1],
      [3, 0],
      [Number.NaN, 0],
      [0, Number.POSITIVE_INFINITY],
    ].forEach(([row = 0, col = 0]) => assert.equal(mayEditCell(protection, row, col), false, `${row},${col}`));
  });
});
