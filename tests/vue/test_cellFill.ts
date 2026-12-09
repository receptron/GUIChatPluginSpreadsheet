// Fill down and fill right, as Excel's Ctrl+D and Ctrl+R.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { copyFillWrites, fillLines, fillRange } from "../../src/vue/cellFill.ts";
import { withCellsWritten } from "../../src/vue/cellBlocks.ts";
import type { StorableCell } from "../../src/core/types.ts";

const range = (top: number, left: number, bottom: number, right: number) => ({ top, left, bottom, right });

describe("fillLines", () => {
  it("runs down each column, or right along each row", () => {
    assert.deepEqual(fillLines(range(0, 0, 1, 1), "down"), [
      [
        { row: 0, col: 0 },
        { row: 1, col: 0 },
      ],
      [
        { row: 0, col: 1 },
        { row: 1, col: 1 },
      ],
    ]);
    assert.deepEqual(fillLines(range(2, 3, 2, 4), "right"), [
      [
        { row: 2, col: 3 },
        { row: 2, col: 4 },
      ],
    ]);
  });

  it("leaves out the rows a filter hides, either way", () => {
    assert.deepEqual(
      fillLines(range(0, 0, 3, 0), "down", new Set([1, 2])).map((line) => line.map(({ row }) => row)),
      [[0, 3]],
    );
    assert.deepEqual(
      fillLines(range(0, 0, 2, 1), "right", new Set([1])).map((line) => line.map(({ row }) => row)),
      [
        [0, 0],
        [2, 2],
      ],
    );
  });
});

describe("fillRange", () => {
  it("is the selection when there is one", () => {
    assert.deepEqual(fillRange(range(1, 1, 4, 2), { row: 1, col: 1 }, "down"), range(1, 1, 4, 2));
  });

  it("is a single cell and the one above it (left of it), as Ctrl+D on one cell copies from above", () => {
    assert.deepEqual(fillRange(null, { row: 3, col: 2 }, "down"), range(2, 2, 3, 2));
    assert.deepEqual(fillRange(null, { row: 3, col: 2 }, "right"), range(3, 1, 3, 2));
  });

  it("is nothing at the sheet's top row (first column)", () => {
    assert.equal(fillRange(null, { row: 0, col: 2 }, "down"), null);
    assert.equal(fillRange(null, { row: 3, col: 0 }, "right"), null);
  });
});

const filled = (data: StorableCell[][], top: number, left: number, bottom: number, right: number, direction: "down" | "right"): StorableCell[][] =>
  withCellsWritten(data, copyFillWrites(data, fillLines(range(top, left, bottom, right), direction)));

describe("copyFillWrites", () => {
  it("copies a formula down with its relative references moved, as fill down of =A1*2 gives =A2*2, =A3*2", () => {
    const data: StorableCell[][] = [[1, "=A1*2"], [2], [3]];
    assert.deepEqual(filled(data, 0, 1, 2, 1, "down"), [
      [1, "=A1*2"],
      [2, "=A2*2"],
      [3, "=A3*2"],
    ]);
  });

  it("keeps $ parts and copies format and style", () => {
    const data: StorableCell[][] = [[{ v: "=$A$1+A1", f: "0.0", s: { bold: true } }, null]];
    assert.deepEqual(filled(data, 0, 0, 0, 1, "right"), [
      [
        { v: "=$A$1+A1", f: "0.0", s: { bold: true } },
        { v: "=$A$1+B1", f: "0.0", s: { bold: true } },
      ],
    ]);
  });

  it("copies values and text unchanged, and an empty first cell empties the rest", () => {
    assert.deepEqual(filled([["x"], [1], [2]], 0, 0, 2, 0, "down"), [["x"], ["x"], ["x"]]);
    assert.deepEqual(filled([[null], [1], [2]], 0, 0, 2, 0, "down"), [[null], [null], [null]]);
  });

  it("fills a block column by column from its first row", () => {
    const data: StorableCell[][] = [
      ["=C1", "=D1"],
      [0, 0],
    ];
    assert.deepEqual(filled(data, 0, 0, 1, 1, "down"), [
      ["=C1", "=D1"],
      ["=C2", "=D2"],
    ]);
  });

  it("writes #REF! where a moved reference leaves the grid", () => {
    const data: StorableCell[][] = [[null], ["=A1048576"], [null]];
    assert.deepEqual(filled(data, 1, 0, 2, 0, "down")[2], ["=#REF!"]);
  });

  it("writes nothing for an empty line", () => {
    assert.deepEqual(copyFillWrites([[1]], [[]]), []);
    assert.deepEqual(copyFillWrites([[1]], []), []);
  });
});
