import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getArrowKeyOffset, nextShownCell, type CellPosition } from "../../src/vue/keyboardNav.ts";
import { isInGrid } from "../../src/vue/editableCell.ts";
import { seededRandom } from "../engine/seededRandom.ts";

const GRID = { rows: 6, cols: 5 };
const nothingHidden = (): boolean => false;
const hiding =
  (rows: readonly number[], cols: readonly number[]) =>
  ({ row, col }: CellPosition): boolean =>
    rows.includes(row) || cols.includes(col);

describe("nextShownCell", () => {
  it("moves one cell each way when nothing is hidden", () => {
    const from = { row: 2, col: 2 };
    assert.deepEqual(nextShownCell("ArrowUp", from, GRID, nothingHidden), { row: 1, col: 2 });
    assert.deepEqual(nextShownCell("ArrowDown", from, GRID, nothingHidden), { row: 3, col: 2 });
    assert.deepEqual(nextShownCell("ArrowLeft", from, GRID, nothingHidden), { row: 2, col: 1 });
    assert.deepEqual(nextShownCell("ArrowRight", from, GRID, nothingHidden), { row: 2, col: 3 });
  });

  it("skips hidden columns and rows, as Excel does", () => {
    const hidden = hiding([3, 4], [1]);
    assert.deepEqual(nextShownCell("ArrowRight", { row: 1, col: 0 }, GRID, hidden), { row: 1, col: 2 });
    assert.deepEqual(nextShownCell("ArrowLeft", { row: 1, col: 2 }, GRID, hidden), { row: 1, col: 0 });
    assert.deepEqual(nextShownCell("ArrowDown", { row: 2, col: 0 }, GRID, hidden), { row: 5, col: 0 });
    assert.deepEqual(nextShownCell("ArrowUp", { row: 5, col: 0 }, GRID, hidden), { row: 2, col: 0 });
  });

  it("stays put going up or left with no shown cell that way, and goes nowhere down or right", () => {
    const hidden = hiding([0, 1], [0]);
    assert.deepEqual(nextShownCell("ArrowUp", { row: 2, col: 1 }, GRID, hidden), { row: 2, col: 1 });
    assert.deepEqual(nextShownCell("ArrowLeft", { row: 2, col: 1 }, GRID, hidden), { row: 2, col: 1 });
    assert.equal(nextShownCell("ArrowDown", { row: 5, col: 1 }, GRID, nothingHidden), null);
    assert.equal(nextShownCell("ArrowRight", { row: 2, col: 4 }, GRID, nothingHidden), null);
    assert.equal(nextShownCell("ArrowRight", { row: 2, col: 2 }, GRID, hiding([], [3, 4])), null);
  });

  it("answers null for other keys, and from a cell the grid shrank away from takes one step back onto it", () => {
    assert.equal(nextShownCell("Enter", { row: 1, col: 1 }, GRID, nothingHidden), null);
    assert.equal(nextShownCell("ArrowRight", { row: 9, col: 1 }, GRID, nothingHidden), null);
    assert.deepEqual(nextShownCell("ArrowUp", { row: 6, col: 1 }, GRID, nothingHidden), { row: 5, col: 1 });
    assert.equal(nextShownCell("ArrowUp", { row: 8, col: 1 }, GRID, nothingHidden), null);
    assert.equal(nextShownCell("ArrowLeft", { row: 1, col: 0 }, { rows: 0, cols: 0 }, nothingHidden), null);
  });

  it("with nothing hidden, moves exactly as one arrow-key step kept on the grid", () => {
    const keys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter"];
    const sizes = [0, 1, 3];
    const indexes = [-1, 0, 1, 2, 3, 4];
    sizes.forEach((rows) =>
      sizes.forEach((cols) =>
        indexes.forEach((row) =>
          indexes.forEach((col) =>
            keys.forEach((key) => {
              const step = getArrowKeyOffset(key, row, col);
              const expected = step !== null && isInGrid({ rows, cols }, step.row, step.col) ? step : null;
              assert.deepEqual(nextShownCell(key, { row, col }, { rows, cols }, nothingHidden), expected, JSON.stringify({ rows, cols, row, col, key }));
            }),
          ),
        ),
      ),
    );
  });

  it("lands on the nearest shown cell that way, and never on a hidden one (generated)", () => {
    const SEED = 1294;
    const random = seededRandom(SEED);
    const keys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
    Array.from({ length: 2000 }, (_, caseIndex) => {
      const pick = (count: number): number[] => Array.from({ length: count }, (__, index) => index).filter(() => random() < 0.3);
      const hidden = hiding(pick(GRID.rows), pick(GRID.cols));
      const from = { row: Math.floor(random() * GRID.rows), col: Math.floor(random() * GRID.cols) };
      const key = keys[Math.floor(random() * keys.length)] ?? "ArrowUp";
      const label = `seed ${SEED} case ${caseIndex} ${key} ${JSON.stringify(from)}`;
      const next = nextShownCell(key, from, GRID, hidden);
      const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[key] ?? [0, 0];
      const path = Array.from({ length: Math.max(GRID.rows, GRID.cols) }, (__, index) => ({
        row: from.row + (step[0] ?? 0) * (index + 1),
        col: from.col + (step[1] ?? 0) * (index + 1),
      }));
      const onGrid = path.filter(({ row, col }) => row >= 0 && row < GRID.rows && col >= 0 && col < GRID.cols);
      const expected = onGrid.find((cell) => !hidden(cell)) ?? (key === "ArrowUp" || key === "ArrowLeft" ? from : null);
      assert.deepEqual(next, expected, label);
    });
  });
});
