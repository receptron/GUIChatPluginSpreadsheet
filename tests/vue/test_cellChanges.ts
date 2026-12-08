// The cells an edit changed, and writing them back: each way, refusing a workbook whose shape changed
// and a cell that no longer holds what the step expects.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cellChanges, withCellChanges, type CellChange } from "../../src/vue/cellChanges.ts";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";

const book = (...sheets: StorableCell[][][]): SpreadsheetSheet[] => sheets.map((data, index) => ({ name: `S${index}`, data }));

const holed = (cells: StorableCell[], index: number): StorableCell[] => {
  const copy = [...cells];
  delete copy[index];
  return copy;
};

describe("cellChanges", () => {
  it("lists nothing for an unchanged workbook, an empty one included", () => {
    assert.deepEqual(cellChanges(book([[1, "a"]]), book([[1, "a"]])), []);
    assert.deepEqual(cellChanges([], []), []);
    assert.deepEqual(cellChanges(book([]), book([])), []);
  });

  it("lists each changed cell with its old and new stored cell, in sheet and reading order", () => {
    const before = book([[1, { v: 2, f: "0.0" }]], [["x"], [null]]);
    const after = book([[1, { v: 3, f: "0.0" }]], [["y"], [{ v: "=A1" }]]);
    assert.deepEqual(cellChanges(before, after), [
      { sheet: 0, row: 0, col: 1, before: { v: 2, f: "0.0" }, after: { v: 3, f: "0.0" } },
      { sheet: 1, row: 0, col: 0, before: "x", after: "y" },
      { sheet: 1, row: 1, col: 0, before: null, after: { v: "=A1" } },
    ]);
  });

  it("sees a change of format or style alone", () => {
    assert.equal(cellChanges(book([[{ v: 1 }]]), book([[{ v: 1, f: "0%" }]]))?.length, 1);
    assert.equal(cellChanges(book([[{ v: 1, s: { bold: true } }]]), book([[{ v: 1 }]]))?.length, 1);
  });

  it("reads a hole in a row as the null it is saved as", () => {
    assert.deepEqual(cellChanges(book([holed([1, 2], 0)]), book([[null, 2]])), []);
    assert.deepEqual(cellChanges(book([holed([1, 2], 0)]), book([[5, 2]])), [{ sheet: 0, row: 0, col: 0, before: null, after: 5 }]);
  });

  it("tells the same values apart by type", () => {
    assert.equal(cellChanges(book([[1]]), book([["1"]]))?.length, 1);
    assert.equal(cellChanges(book([[true]]), book([["TRUE"]]))?.length, 1);
    assert.equal(cellChanges(book([[null]]), book([[""]]))?.length, 1);
  });

  it("answers null when the workbook's shape changed", () => {
    assert.equal(cellChanges(book([[1]]), book([[1]], [[2]])), null);
    assert.equal(cellChanges(book([[1]], [[2]]), book([[1]])), null);
    assert.equal(cellChanges(book([[1]]), book([[1], [2]])), null);
    assert.equal(cellChanges(book([[1]]), book([[1, 2]])), null);
    assert.equal(cellChanges(book([[1, 2]]), book([[1]])), null);
    assert.equal(cellChanges(book([[1]]), [{ name: "Renamed", data: [[1]] }]), null);
    assert.equal(cellChanges(book([[1]]), [{ name: "S0", data: [[1]], functions: [] }]), null);
  });
});

const change = (before: StorableCell, after: StorableCell, at: Partial<CellChange> = {}): CellChange => ({ sheet: 0, row: 0, col: 0, before, after, ...at });

describe("withCellChanges", () => {
  it("writes each cell's before to undo and its after to redo", () => {
    const changes = [change(1, 2), change("a", "b", { sheet: 1, row: 1, col: 1 })];
    const edited = book(
      [[2]],
      [
        [null, null],
        [null, "b"],
      ],
    );
    const original = book(
      [[1]],
      [
        [null, null],
        [null, "a"],
      ],
    );
    assert.deepEqual(withCellChanges(edited, changes, "before"), original);
    assert.deepEqual(withCellChanges(original, changes, "after"), edited);
  });

  it("leaves the sheets it was given as they were", () => {
    const edited = book([[2, 3]]);
    const text = JSON.stringify(edited);
    withCellChanges(edited, [change(1, 2)], "before");
    assert.equal(JSON.stringify(edited), text);
  });

  it("answers the sheets unchanged for an edit of no cells", () => {
    assert.deepEqual(withCellChanges(book([[1]]), [], "before"), book([[1]]));
  });

  it("refuses when a cell no longer holds the other side", () => {
    assert.equal(withCellChanges(book([[9]]), [change(1, 2)], "before"), null);
    assert.equal(withCellChanges(book([[2]]), [change(1, 2)], "after"), null);
    // One cell out of place refuses the whole step.
    assert.equal(withCellChanges(book([[2, 9]]), [change(1, 2), change(3, 4, { col: 1 })], "before"), null);
  });

  it("refuses a cell the sheets no longer have", () => {
    assert.equal(withCellChanges(book([[2]]), [change(1, 2, { sheet: 1 })], "before"), null);
    assert.equal(withCellChanges(book([[2]]), [change(1, 2, { row: 1 })], "before"), null);
    assert.equal(withCellChanges(book([[2]]), [change(null, 2, { col: 1 })], "before"), null);
  });

  it("matches a hole against a null side", () => {
    assert.deepEqual(withCellChanges(book([holed([1, 2], 0)]), [change(5, null)], "before"), book([[5, 2]]));
  });
});
