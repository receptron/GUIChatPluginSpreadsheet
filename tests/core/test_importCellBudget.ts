// How many rows an opened CSV or workbook keeps: the rows its cell limit allows, never more than its row limit.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { IMPORT_LIMITS, importLimitsText, keptRowCount, MAX_IMPORTED_CELLS, MAX_IMPORTED_ROWS } from "../../src/core/importCellBudget.js";

describe("keptRowCount", () => {
  it("keeps the rows the cell limit allows while they are within the row limit", () => {
    assert.equal(keptRowCount(0), 0);
    assert.equal(keptRowCount(MAX_IMPORTED_ROWS - 1), MAX_IMPORTED_ROWS - 1);
    assert.equal(keptRowCount(MAX_IMPORTED_ROWS), MAX_IMPORTED_ROWS);
  });
  it("keeps no more than the row limit", () => {
    assert.equal(keptRowCount(MAX_IMPORTED_ROWS + 1), MAX_IMPORTED_ROWS);
    assert.equal(keptRowCount(MAX_IMPORTED_CELLS), MAX_IMPORTED_ROWS);
    assert.equal(keptRowCount(Number.POSITIVE_INFINITY), MAX_IMPORTED_ROWS);
  });
  it("follows the limits it is given", () => {
    assert.equal(keptRowCount(5, { cells: 10, rows: 3 }), 3);
    assert.equal(keptRowCount(2, { cells: 10, rows: 3 }), 2);
    assert.equal(keptRowCount(5, { cells: 10, rows: 0 }), 0);
  });
});

describe("the import limits", () => {
  it("bound rows below cells, so a sheet of one column is bounded by rows", () => assert.ok(MAX_IMPORTED_ROWS < MAX_IMPORTED_CELLS));
  it("are stated with grouped digits", () => {
    assert.equal(importLimitsText(), "1,000,000 cells and 250,000 rows");
    assert.equal(importLimitsText({ cells: 12, rows: 3 }), "12 cells and 3 rows");
    assert.deepEqual(IMPORT_LIMITS, { cells: MAX_IMPORTED_CELLS, rows: MAX_IMPORTED_ROWS });
  });
});
