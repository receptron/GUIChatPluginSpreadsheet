// The heading menu: which rows or columns a right-click names, and the change each entry makes.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { headingChange, headingLabel, headingTargetOf, type HeadingTarget } from "../../src/vue/headingTarget.ts";
import { columnHeadingIdOf, rowHeadingIdOf } from "../../src/vue/sheetHeadings.ts";
import { rangeBetween } from "../../src/vue/selection.ts";

const rowsAt = (first: number, count: number): HeadingTarget => ({ axis: "row", first, count });
const columnsAt = (first: number, count: number): HeadingTarget => ({ axis: "column", first, count });

describe("headingTargetOf", () => {
  it("names the row or column clicked when nothing is selected", () => {
    assert.deepEqual(headingTargetOf(rowHeadingIdOf(4), null), rowsAt(4, 1));
    assert.deepEqual(headingTargetOf(columnHeadingIdOf(27), null), columnsAt(27, 1));
  });

  it("names every row or column of a selection covering the one clicked", () => {
    const selection = rangeBetween({ row: 2, col: 1 }, { row: 5, col: 3 });
    assert.deepEqual(headingTargetOf(rowHeadingIdOf(3), selection), rowsAt(2, 4));
    assert.deepEqual(headingTargetOf(columnHeadingIdOf(3), selection), columnsAt(1, 3));
  });

  it("names only the one clicked when the selection does not cover it", () => {
    const selection = rangeBetween({ row: 2, col: 1 }, { row: 5, col: 3 });
    assert.deepEqual(headingTargetOf(rowHeadingIdOf(6), selection), rowsAt(6, 1));
    assert.deepEqual(headingTargetOf(columnHeadingIdOf(0), selection), columnsAt(0, 1));
  });

  it("names nothing for an id that is no heading", () => {
    ["", "spreadsheet-table-B4", "spreadsheet-table-row-0", "spreadsheet-table-row-x", "spreadsheet-table-col-1", "other"].forEach((id) =>
      assert.equal(headingTargetOf(id, null), null, id),
    );
  });
});

describe("headingChange", () => {
  it("inserts before, after, or deletes the target, 1-based", () => {
    assert.deepEqual(headingChange(rowsAt(4, 3), "insertBefore", "S"), { sheet: "S", axis: "row", kind: "insert", at: 5, count: 3 });
    assert.deepEqual(headingChange(rowsAt(4, 3), "insertAfter", "S"), { sheet: "S", axis: "row", kind: "insert", at: 8, count: 3 });
    assert.deepEqual(headingChange(columnsAt(0, 1), "delete", "S"), { sheet: "S", axis: "column", kind: "delete", at: 1, count: 1 });
  });
});

describe("headingLabel", () => {
  it("names the target as Excel writes rows and columns", () => {
    assert.equal(headingLabel(rowsAt(4, 1)), "5");
    assert.equal(headingLabel(rowsAt(4, 3)), "5:7");
    assert.equal(headingLabel(columnsAt(1, 1)), "B");
    assert.equal(headingLabel(columnsAt(25, 2)), "Z:AA");
  });
});
