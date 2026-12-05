import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cellsIn, isMultiCell, rangeBetween, selectionStats, selectionSummary } from "../../src/vue/selection.js";
import en from "../../src/lang/en.js";
import ja from "../../src/lang/ja.js";
import { SpreadsheetError } from "../../src/engine/spreadsheet-errors.js";

describe("rangeBetween", () => {
  it("orders the corners whichever way the selection was dragged", () => {
    const expected = { top: 1, left: 0, bottom: 3, right: 2 };
    assert.deepEqual(rangeBetween({ row: 1, col: 0 }, { row: 3, col: 2 }), expected);
    assert.deepEqual(rangeBetween({ row: 3, col: 2 }, { row: 1, col: 0 }), expected);
    assert.deepEqual(rangeBetween({ row: 3, col: 0 }, { row: 1, col: 2 }), expected);
  });
});

describe("isMultiCell", () => {
  it("is false for one cell and true for a row, a column or a block", () => {
    assert.equal(isMultiCell({ top: 2, left: 2, bottom: 2, right: 2 }), false);
    assert.equal(isMultiCell({ top: 2, left: 2, bottom: 2, right: 3 }), true);
    assert.equal(isMultiCell({ top: 2, left: 2, bottom: 3, right: 2 }), true);
  });
});

describe("cellsIn", () => {
  it("lists the cells row by row, leaving out those past the data", () => {
    const values = [[1, 2, 3], [4]];
    assert.deepEqual(cellsIn({ top: 0, left: 1, bottom: 5, right: 5 }, values), [
      { row: 0, col: 1 },
      { row: 0, col: 2 },
    ]);
    assert.deepEqual(cellsIn({ top: 0, left: 0, bottom: 1, right: 0 }, values), [
      { row: 0, col: 0 },
      { row: 1, col: 0 },
    ]);
    assert.deepEqual(cellsIn({ top: 4, left: 4, bottom: 6, right: 6 }, values), []);
    assert.deepEqual(cellsIn({ top: 0, left: 0, bottom: 1, right: 1 }, []), []);
  });
});

describe("selectionStats", () => {
  it("sums only numbers, and counts text, logical values and errors as something", () => {
    const values = [
      [10, "x", true],
      [20, "", null],
      [new SpreadsheetError("#DIV/0!"), 30, undefined],
    ];
    assert.deepEqual(selectionStats(values, { top: 0, left: 0, bottom: 2, right: 2 }), {
      count: 6,
      numbers: 3,
      sum: 60,
      average: 20,
      min: 10,
      max: 30,
      errors: 1,
    });
  });

  it("answers no average, minimum or maximum when there is no number", () => {
    const stats = selectionStats([["a", "b"]], { top: 0, left: 0, bottom: 0, right: 1 });
    assert.deepEqual(stats, { count: 2, numbers: 0, sum: 0, average: null, min: null, max: null, errors: 0 });
    assert.deepEqual(selectionStats([], { top: 0, left: 0, bottom: 3, right: 3 }).count, 0);
  });

  it("counts negative numbers and zero, and leaves out non-finite numbers and numeric text", () => {
    const stats = selectionStats([[-5, 0, Number.NaN, Number.POSITIVE_INFINITY, "7"]], { top: 0, left: 0, bottom: 0, right: 4 });
    assert.equal(stats.numbers, 2);
    assert.equal(stats.sum, -5);
    assert.equal(stats.min, -5);
    assert.equal(stats.max, 0);
  });

  it("copes with a selection too large to spread into Math.min", () => {
    const LARGE_ROWS = 200_000;
    const values = Array.from({ length: LARGE_ROWS }, (_, row) => [row]);
    const stats = selectionStats(values, { top: 0, left: 0, bottom: LARGE_ROWS - 1, right: 0 });
    assert.equal(stats.min, 0);
    assert.equal(stats.max, LARGE_ROWS - 1);
    assert.equal(stats.numbers, LARGE_ROWS);
  });
});

describe("selectionSummary", () => {
  it("lists every figure in the locale's notation when the selection holds numbers and an error", () => {
    const stats = selectionStats([[1234.5, 0.1, 0.2, new SpreadsheetError("#N/A")]], { top: 0, left: 0, bottom: 0, right: 3 });
    assert.deepEqual(selectionSummary(stats, en.selectionLabels, "en-US"), [
      { label: "Count", value: "4" },
      { label: "Sum", value: "1,234.8" },
      { label: "Average", value: "411.6" },
      { label: "Min", value: "0.1" },
      { label: "Max", value: "1,234.5" },
      { label: "Errors", value: "1" },
    ]);
    assert.equal(selectionSummary(stats, en.selectionLabels, "de-DE")[1]?.value, "1.234,8");
  });

  it("gives the count alone for a selection of text", () => {
    const stats = selectionStats([["a", "b", ""]], { top: 0, left: 0, bottom: 0, right: 2 });
    assert.deepEqual(selectionSummary(stats, ja.selectionLabels, "ja-JP"), [{ label: ja.selectionLabels.count, value: "2" }]);
  });

  it("keeps every digit a person can enter, and drops float noise past them", () => {
    const precise = selectionStats([[0.12345678901, 0]], { top: 0, left: 0, bottom: 0, right: 1 });
    assert.deepEqual(
      selectionSummary(precise, en.selectionLabels, "en-US").map((item) => item.value),
      ["2", "0.12345678901", "0.061728394505", "0", "0.12345678901"],
    );
    const large = selectionStats([[123456789012345, 0.1, 0.2]], { top: 0, left: 0, bottom: 0, right: 2 });
    assert.equal(selectionSummary(large, en.selectionLabels, "en-US")[1]?.value, "123,456,789,012,345");
    const noisy = selectionStats([[0.1, 0.2]], { top: 0, left: 0, bottom: 0, right: 1 });
    assert.equal(selectionSummary(noisy, en.selectionLabels, "en-US")[1]?.value, "0.3");
  });

  it("shows a sum of zero when the numbers cancel out", () => {
    const stats = selectionStats([[5, -5]], { top: 0, left: 0, bottom: 0, right: 1 });
    assert.deepEqual(
      selectionSummary(stats, en.selectionLabels, "en-US").map((item) => item.value),
      ["2", "0", "0", "-5", "5"],
    );
  });
});
