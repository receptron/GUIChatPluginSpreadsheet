// The cells the cell editor reaches and writes: the whole drawn grid, a cell past the end of a short row
// included, as an empty one; and a write that pads only the row it lands in.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { gridSizeOf, isInGrid, storedCellAt, withCellWritten } from "../../src/vue/editableCell.ts";
import type { StorableCell } from "../../src/core/types.ts";

const SHORT_ROW_SHEET: StorableCell[][] = [[{ v: "A" }], [{ v: "B" }, { v: "C" }]];

const holed = (cells: StorableCell[], index: number): StorableCell[] => {
  const copy = [...cells];
  delete copy[index];
  return copy;
};

describe("gridSizeOf", () => {
  it("is as long as the rows and as wide as the widest", () => {
    assert.deepEqual(gridSizeOf(SHORT_ROW_SHEET), { rows: 2, cols: 2 });
    assert.deepEqual(gridSizeOf([[1, 2, 3], [], [4]]), { rows: 3, cols: 3 });
  });

  it("counts a row that is not an array as an empty row", () => {
    assert.deepEqual(gridSizeOf([null, "abc", { length: 9 }, [1]]), { rows: 4, cols: 1 });
  });

  it("is empty for no rows, or rows with no cells", () => {
    assert.deepEqual(gridSizeOf([]), { rows: 0, cols: 0 });
    assert.deepEqual(gridSizeOf([[], []]), { rows: 2, cols: 0 });
  });
});

describe("isInGrid", () => {
  const size = gridSizeOf(SHORT_ROW_SHEET);

  it("takes a cell past the end of a short row, as it is drawn", () => {
    assert.equal(isInGrid(size, 0, 1), true);
    assert.equal(isInGrid(size, 0, 0), true);
    assert.equal(isInGrid(size, 1, 1), true);
  });

  it("refuses a cell outside the grid", () => {
    assert.equal(isInGrid(size, 2, 0), false);
    assert.equal(isInGrid(size, 0, 2), false);
    assert.equal(isInGrid(size, -1, 0), false);
    assert.equal(isInGrid(size, 0, -1), false);
  });

  it("refuses an address that is not a whole number", () => {
    [Number.NaN, 0.5, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY].forEach((bad) => {
      assert.equal(isInGrid(size, bad, 0), false);
      assert.equal(isInGrid(size, 0, bad), false);
    });
  });

  it("refuses every cell of an empty grid", () => {
    assert.equal(isInGrid({ rows: 0, cols: 0 }, 0, 0), false);
    assert.equal(isInGrid({ rows: 2, cols: 0 }, 0, 0), false);
  });
});

describe("storedCellAt", () => {
  it("reads the cell a row stores", () => {
    assert.deepEqual(storedCellAt(SHORT_ROW_SHEET, 1, 1), { v: "C" });
    assert.equal(storedCellAt([[5]], 0, 0), 5);
  });

  it("reads null past the end of a row, past the last row, and at a hole", () => {
    assert.equal(storedCellAt(SHORT_ROW_SHEET, 0, 1), null);
    assert.equal(storedCellAt(SHORT_ROW_SHEET, 5, 0), null);
    assert.equal(storedCellAt([holed([1, 2], 0)], 0, 0), null);
  });

  it("reads null from a missing or null row, and at an address that is not a cell", () => {
    assert.equal(storedCellAt([null, [1]], 0, 0), null);
    assert.equal(storedCellAt([undefined, [1]], 0, 0), null);
    assert.equal(storedCellAt([[1, 2]], 0, -1), null);
    assert.equal(storedCellAt([[1, 2]], 0, 0.5), null);
  });
});

describe("withCellWritten", () => {
  it("pads a short row with empty cells up to the cell written", () => {
    assert.deepEqual(withCellWritten(SHORT_ROW_SHEET, { row: 0, col: 1 }, { v: "X" }), [
      [{ v: "A" }, { v: "X" }],
      [{ v: "B" }, { v: "C" }],
    ]);
    assert.deepEqual(withCellWritten([[1]], { row: 0, col: 3 }, 9), [[1, null, null, 9]]);
  });

  it("adds empty rows up to a row past the last", () => {
    assert.deepEqual(withCellWritten([[1]], { row: 2, col: 1 }, 9), [[1], [], [null, 9]]);
  });

  it("overwrites a stored cell and keeps the cells after it", () => {
    assert.deepEqual(withCellWritten([[1, 2, 3]], { row: 0, col: 1 }, 9), [[1, 9, 3]]);
  });

  it("writes a hole in the edited row as null, as JSON saves it", () => {
    assert.deepEqual(withCellWritten([holed([1, 2, 3], 0)], { row: 0, col: 2 }, 9), [[null, 2, 9]]);
  });

  it("replaces a null row", () => {
    assert.deepEqual(withCellWritten([null, [1]], { row: 0, col: 1 }, 9), [[null, 9], [1]]);
  });

  it("leaves the rows it was given, and every other row, as they were", () => {
    const rows: StorableCell[][] = [[1], [2, 3]];
    const written = withCellWritten(rows, { row: 0, col: 2 }, 9);
    assert.deepEqual(rows, [[1], [2, 3]]);
    assert.equal(written[1], rows[1]);
  });
});

// Generated ragged sheets: short, null and holed rows, at addresses inside and around the grid.
const GENERATED_SHEETS = 2000;
const GENERATOR_SEED = 1208;
const LCG_MULTIPLIER = 1103515245;
const LCG_INCREMENT = 12345;
const LCG_MODULUS = 2147483648;
const MAX_ROWS = 5;
const MAX_ROW_LENGTH = 5;
const ADDRESS_SPAN = 7;
const NULL_ROW_CHANCE = 0.1;
const HOLE_CHANCE = 0.2;
const CELLS: readonly StorableCell[] = [null, 1, "x", { v: 2 }, { v: "=A1", s: { bold: true } }];

function seededRandom(seed: number): () => number {
  const state = { value: seed };
  return () => {
    state.value = (state.value * LCG_MULTIPLIER + LCG_INCREMENT) % LCG_MODULUS;
    return state.value / LCG_MODULUS;
  };
}

function generatedSheet(random: () => number): (StorableCell[] | null)[] {
  const below = (count: number): number => Math.floor(random() * count);
  const row = (): StorableCell[] | null => {
    if (random() < NULL_ROW_CHANCE) return null;
    const cells = Array.from({ length: below(MAX_ROW_LENGTH) }, () => CELLS[below(CELLS.length)] ?? null);
    return cells.length > 0 && random() < HOLE_CHANCE ? holed(cells, below(cells.length)) : cells;
  };
  return Array.from({ length: below(MAX_ROWS) }, row);
}

const widest = (rows: readonly (StorableCell[] | null)[]): number => Math.max(0, ...rows.map((cells) => cells?.length ?? 0));

describe("generated ragged sheets", () => {
  const random = seededRandom(GENERATOR_SEED);
  const address = (): number => Math.floor(random() * ADDRESS_SPAN) - 1;
  const cases = Array.from({ length: GENERATED_SHEETS }, () => ({ rows: generatedSheet(random), at: { row: address(), col: address() } }));

  it(`opens exactly the cells of the drawn grid (seed ${GENERATOR_SEED})`, () => {
    cases.forEach(({ rows, at }) => {
      const drawn = at.row >= 0 && at.row < rows.length && at.col >= 0 && at.col < widest(rows);
      assert.equal(isInGrid(gridSizeOf(rows), at.row, at.col), drawn, JSON.stringify({ rows, at }));
    });
  });

  it(`writes the cell and keeps every other stored cell (seed ${GENERATOR_SEED})`, () => {
    cases
      .filter(({ at }) => at.row >= 0 && at.col >= 0)
      .forEach(({ rows, at }) => {
        const written = withCellWritten(rows, at, "new");
        assert.equal(storedCellAt(written, at.row, at.col), "new");
        const others = Array.from({ length: Math.max(rows.length, at.row + 1) }, (_, row) => row).flatMap((row) =>
          Array.from({ length: Math.max(widest(rows), at.col + 1) }, (_, col) => ({ row, col })),
        );
        others
          .filter(({ row, col }) => row !== at.row || col !== at.col)
          .forEach(({ row, col }) => assert.deepEqual(storedCellAt(written, row, col), storedCellAt(rows, row, col), JSON.stringify({ rows, at, row, col })));
        assert.ok(Object.keys(written[at.row] ?? []).length === written[at.row]?.length, "the written row has no hole");
      });
  });
});
