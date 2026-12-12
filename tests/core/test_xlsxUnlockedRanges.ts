// Unlocked cells of an opened sheet as ranges: Excel's layering (cell, else formatted row, else column),
// checked case by case and against a cell-by-cell model over generated sheets.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  between,
  lastWins,
  MAX_IMPORTED_UNLOCKED_RANGES,
  overlaid,
  unlockedRanges,
  type CellLocks,
  type Run,
  type Span,
} from "../../src/core/xlsxUnlockedRanges.js";
import { readArea } from "../../src/core/conditionalFormat.js";
import { seededRandom, type Random } from "../engine/seededRandom.js";
import { workBudget } from "./workBudget.ts";

const SEED = 1290;
const GENERATED = 400;
const MAX_SIDE = 7;

const locksOf = (partial: Partial<CellLocks>): CellLocks => ({ cells: [], rows: new Map(), columns: [], height: 3, width: 3, dataRows: 3, ...partial });

/** The cells `ranges` cover, read as the protection reads them, as "row,col" keys within the grid. */
function painted(ranges: readonly string[], locks: CellLocks): Set<string> {
  const keys = new Set<string>();
  ranges.forEach((range) => {
    const area = readArea(range, locks.dataRows);
    assert.ok(area !== null, `range ${range} reads`);
    Array.from({ length: area.bottom - area.top + 1 }, (_, r) =>
      Array.from({ length: area.right - area.left + 1 }, (__, c) => keys.add(`${area.top + r},${area.left + c}`)),
    );
  });
  return keys;
}

/** Excel's rule, cell by cell: a written cell's own format, else its formatted row's, else its column's. */
function modelUnlocked(locks: CellLocks): Set<string> {
  const written = new Map(locks.cells.map((cell) => [`${cell.row},${cell.col}`, cell.unlocked]));
  const inColumns = (col: number): boolean => locks.columns.some(([first, last]) => col >= first && col <= last);
  const keys = new Set<string>();
  Array.from({ length: locks.height }, (_, row) =>
    Array.from({ length: locks.width }, (__, col) => {
      const key = `${row},${col}`;
      if (written.get(key) ?? locks.rows.get(row) ?? inColumns(col)) keys.add(key);
    }),
  );
  return keys;
}

describe("between and overlaid", () => {
  it("clip runs to a column span", () => {
    const runs: Run[] = [
      [0, 2],
      [5, 9],
    ];
    assert.deepEqual(between(runs, 1, 6), [
      [1, 2],
      [5, 6],
    ]);
    assert.deepEqual(between(runs, 3, 4), []);
    assert.deepEqual(between(runs, 4, 3), []);
    assert.deepEqual(between([], 0, 5), []);
  });

  it("let spans set their columns over a base, joining touching runs", () => {
    assert.deepEqual(overlaid([[0, 9]], [{ run: [3, 3], unlocked: false }], 10), [
      [0, 2],
      [4, 9],
    ]);
    assert.deepEqual(overlaid([], [{ run: [2, 4], unlocked: true }], 10), [[2, 4]]);
    assert.deepEqual(overlaid([[0, 1]], [{ run: [2, 2], unlocked: true }], 10), [[0, 2]]);
    assert.deepEqual(overlaid([[0, 9]], [{ run: [8, 20], unlocked: true }], 5), [[0, 4]]);
  });
});

describe("lastWins", () => {
  it("splits overlapping spans so the later one sets the columns they share", () => {
    const spans = [
      { run: [0, 5], unlocked: true },
      { run: [2, 3], unlocked: false },
      { run: [8, 9], unlocked: true },
    ] satisfies Span[];
    assert.deepEqual(lastWins(spans, 20), [
      { run: [0, 1], unlocked: true },
      { run: [2, 3], unlocked: false },
      { run: [4, 5], unlocked: true },
      { run: [8, 9], unlocked: true },
    ]);
    assert.deepEqual(lastWins([], 20), []);
    assert.deepEqual(lastWins(spans, 5), [
      { run: [0, 1], unlocked: true },
      { run: [2, 3], unlocked: false },
      { run: [4, 4], unlocked: true },
    ]);
  });

  // Each column is set once and each walk to an unset column is shortened for the next, so the walks visit a few
  // columns per column and span; walking past every set column again visits each once per span.
  it("sets each column once, so many overlapping spans stay quick", () => {
    const width = 16_384;
    const VISITS_PER_COLUMN_AND_SPAN = 4;
    const spans = Array.from({ length: width }, (_, index): Span => ({ run: [0, width - 1 - index], unlocked: index % 2 === 0 }));
    const { meter } = workBudget(VISITS_PER_COLUMN_AND_SPAN * (width + spans.length));
    assert.equal(lastWins(spans, width, meter).length, width);
  });
});

describe("unlockedRanges", () => {
  it("lists nothing for a grid with nothing unlocked, or no grid", () => {
    assert.deepEqual(unlockedRanges(locksOf({})), { ranges: [], cut: false });
    assert.deepEqual(unlockedRanges(locksOf({ cells: [{ row: 0, col: 0, unlocked: true }], height: 0 })), { ranges: [], cut: false });
  });

  it("writes unlocked written cells, joining neighbours into one range", () => {
    const cells = [0, 1, 2].map((row) => ({ row, col: 1, unlocked: true }));
    assert.deepEqual(unlockedRanges(locksOf({ cells, height: 4, dataRows: 4 })).ranges, ["B1:B3"]);
  });

  it("writes an unlocked column as a whole column only when it spans the data's rows", () => {
    assert.deepEqual(unlockedRanges(locksOf({ columns: [[1, 1]] })).ranges, ["B:B"]);
    assert.deepEqual(unlockedRanges(locksOf({ columns: [[1, 1]], height: 5 })).ranges, ["B1:B5"]);
  });

  it("keeps a locked written cell locked inside an unlocked column", () => {
    const locks = locksOf({ columns: [[1, 1]], cells: [{ row: 1, col: 1, unlocked: false }] });
    assert.deepEqual(unlockedRanges(locks).ranges, ["B1", "B3"]);
  });

  it("lets a formatted row decide its unwritten cells over the columns", () => {
    const locked = locksOf({ columns: [[0, 2]], rows: new Map([[1, false]]) });
    assert.deepEqual(unlockedRanges(locked).ranges, ["A1:C1", "A3:C3"]);
    const unlocked = locksOf({ rows: new Map([[1, true]]), width: 2 });
    assert.deepEqual(unlockedRanges(unlocked).ranges, ["A2:B2"]);
  });

  it("caps the ranges, leaving the rest locked", () => {
    const side = 2 * Math.ceil(Math.sqrt(MAX_IMPORTED_UNLOCKED_RANGES)) + 2;
    const cells = Array.from({ length: side * side }, (_, index) => ({
      row: Math.floor(index / side),
      col: index % side,
      unlocked: (index + Math.floor(index / side)) % 2 === 0,
    }));
    const locks = locksOf({ cells, height: side, width: side, dataRows: side });
    const { ranges, cut } = unlockedRanges(locks);
    assert.equal(cut, true);
    assert.equal(ranges.length, MAX_IMPORTED_UNLOCKED_RANGES);
    const model = modelUnlocked(locks);
    painted(ranges, locks).forEach((key) => assert.ok(model.has(key), `${key} is unlocked in the file`));
  });
});

const below = (random: Random, limit: number): number => Math.floor(random() * limit);

function generatedLocks(random: Random): CellLocks {
  const [height, width] = [1 + below(random, MAX_SIDE), 1 + below(random, MAX_SIDE)];
  const cells = Array.from({ length: below(random, height * width) }, () => ({
    row: below(random, height + 2),
    col: below(random, width + 2),
    unlocked: random() < 0.5,
  }));
  const rows = new Map(Array.from({ length: below(random, 3) }, (): [number, boolean] => [below(random, height + 1), random() < 0.5]));
  const columns = Array.from({ length: below(random, 3) }, (): Run => {
    const first = below(random, width + 1);
    return [first, first + below(random, 3)];
  });
  return { cells, rows, columns, height, width, dataRows: random() < 0.5 ? height : below(random, height + 1) };
}

describe("unlockedRanges against a cell-by-cell model", () => {
  it(`unlocks exactly the cells Excel's layering unlocks (seed ${SEED})`, () => {
    const random = seededRandom(SEED);
    Array.from({ length: GENERATED }, (_, index) => {
      const locks = generatedLocks(random);
      const { ranges, cut } = unlockedRanges(locks);
      assert.equal(cut, false);
      assert.deepEqual([...painted(ranges, locks)].toSorted(), [...modelUnlocked(locks)].toSorted(), `sheet ${index}: ${JSON.stringify(ranges)}`);
    });
  });
});
