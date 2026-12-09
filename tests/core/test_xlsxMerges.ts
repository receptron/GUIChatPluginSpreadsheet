import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { importedMerges } from "../../src/core/xlsxMerges.js";
import { EXCEL_COLUMNS, EXCEL_ROWS } from "../../src/engine/excelGrid.js";

const range = (top: number, left: number, bottom: number, right: number): unknown => ({ s: { r: top, c: left }, e: { r: bottom, c: right } });
const ALL_ROWS = EXCEL_ROWS;

describe("importedMerges: a worksheet's stored merges as A1 ranges", () => {
  it("reads each range in the file's order", () => {
    assert.deepEqual(importedMerges([range(0, 0, 0, 2), range(3, 1, 5, 1), range(9, 26, 10, 27)], ALL_ROWS), ["A1:C1", "B4:B6", "AA10:AB11"]);
  });

  it("reads a range written with its ends reversed as the block it spans", () => {
    assert.deepEqual(importedMerges([range(4, 3, 1, 0)], ALL_ROWS), ["A2:D5"]);
    assert.deepEqual(importedMerges([range(0, 2, 1, 0)], ALL_ROWS), ["A1:C2"]);
  });

  it("keeps the last row and column of the grid", () => {
    assert.deepEqual(importedMerges([range(EXCEL_ROWS - 2, EXCEL_COLUMNS - 2, EXCEL_ROWS - 1, EXCEL_COLUMNS - 1)], ALL_ROWS), [
      `XFC${EXCEL_ROWS - 1}:XFD${EXCEL_ROWS}`,
    ]);
  });

  it("keeps overlapping ranges for the sheet's merge rule to refuse", () => {
    assert.deepEqual(importedMerges([range(0, 0, 1, 1), range(1, 1, 2, 2)], ALL_ROWS), ["A1:B2", "B2:C3"]);
  });

  it("skips one-cell ranges and ranges off the grid", () => {
    assert.deepEqual(importedMerges([range(2, 2, 2, 2), range(0, 0, EXCEL_ROWS, 0), range(0, 0, 0, EXCEL_COLUMNS), range(0, 0, 0, 1)], ALL_ROWS), ["A1:B1"]);
  });

  it("skips blocks starting at or below the row limit of a cut sheet, and keeps one starting above it", () => {
    assert.deepEqual(importedMerges([range(0, 0, 0, 1), range(4, 0, 4, 1), range(3, 0, 6, 0), range(5, 0, 5, 1)], 4), ["A1:B1", "A4:A7"]);
    assert.deepEqual(importedMerges([range(0, 0, 0, 1)], 0), []);
  });

  it("reads nothing from what is not a list, and skips entries that are not ranges", () => {
    [undefined, null, "A1:B1", 3, { s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }].forEach((stored) => assert.deepEqual(importedMerges(stored, ALL_ROWS), []));
    const malformed = [
      null,
      "A1:B2",
      {},
      { s: { r: 0, c: 0 } },
      { s: { r: -1, c: 0 }, e: { r: 0, c: 1 } },
      { s: { r: 0.5, c: 0 }, e: { r: 0, c: 1 } },
      { s: { r: "0", c: 0 }, e: { r: 0, c: 1 } },
      { s: { r: 0, c: 0 }, e: { r: Number.NaN, c: 1 } },
      { s: { r: 0, c: 0 }, e: { r: Number.POSITIVE_INFINITY, c: 1 } },
      { s: [0, 0], e: [0, 1] },
    ];
    assert.deepEqual(importedMerges([...malformed, range(0, 0, 0, 1)], ALL_ROWS), ["A1:B1"]);
  });
});
