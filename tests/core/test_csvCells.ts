// CSV fields typed as cells: a number, a logical, a formula, or the text, keeping codes and long IDs as text.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { csvFieldValue, csvSheetData } from "../../src/core/csvCells.js";
import type { ImportLimits } from "../../src/core/importCellBudget.js";
import { calculateSheet, normalizeData } from "../../src/engine/index.js";

describe("csvFieldValue", () => {
  it("reads a plain number as the number JavaScript and pandas read", () => {
    const cases: [string, number][] = [
      ["42", 42],
      ["-1.5", -1.5],
      ["+8", 8],
      [".5", 0.5],
      ["5.", 5],
      ["2e3", 2000],
      ["1E-7", 1e-7],
      ["0", 0],
      ["0.25", 0.25],
      ["0.30000000000000004", 0.30000000000000004],
      [" 7 ", 7],
      ["100000000000000000000", 1e20],
      ["1e+21", 1e21],
    ];
    cases.forEach(([field, value]) => assert.equal(csvFieldValue(field), value, field));
  });
  it("reads TRUE and FALSE in any case as logicals", () => {
    assert.equal(csvFieldValue("TRUE"), true);
    assert.equal(csvFieldValue("false"), false);
    assert.equal(csvFieldValue(" True "), true);
  });
  it("keeps a formula as a formula", () => {
    assert.equal(csvFieldValue("=SUM(A1:A3)"), "=SUM(A1:A3)");
  });
  it("reads an apostrophe-guarded field as the text after the apostrophe, never typed", () => {
    assert.equal(csvFieldValue("'-5"), "-5");
    assert.equal(csvFieldValue("'+81"), "+81");
    assert.equal(csvFieldValue("''=x"), "'=x");
  });
  it("reads a guarded field starting with = as the formula giving that text", () => {
    assert.equal(csvFieldValue("'=SUM(A1)"), '="=SUM(A1)"');
    assert.equal(csvFieldValue('\'=say "hi"'), '="=say ""hi"""');
  });
  it("reads an apostrophe before anything else as part of the text", () => {
    assert.equal(csvFieldValue("'abc"), "'abc");
    assert.equal(csvFieldValue("'5"), "'5");
  });
  it("is blank for an empty field, but keeps a field of spaces", () => {
    assert.equal(csvFieldValue(""), null);
    assert.equal(csvFieldValue("  "), "  ");
  });
  it("keeps as text what a number would lose: a leading-zero code, a whole number past exact digits", () => {
    ["007", "00123", "-01.5", "+0012", "12345678901234567890", "9007199254740993"].forEach((field) => assert.equal(csvFieldValue(field), field));
  });
  it("keeps as text anything that is not a plain number: grouped, currency, percent, dates, words", () => {
    ["1,200", "$5", "25%", "2025-01-15", "01/15/2025", "NA", "NaN", "Infinity", "1e400", "12abc", "0x1F", "TRUE!", " padded ", "yes"].forEach((field) =>
      assert.equal(csvFieldValue(field), field),
    );
  });
  it("leaves a date as text the engine calculates as that date", () => {
    const data = normalizeData([[{ v: csvFieldValue("2025-01-15") }, { v: "=A1+1" }]]);
    const calculated = calculateSheet({ name: "S", data }, [{ name: "S", data }], { skipFormatting: true }).data[0];
    const SERIAL_2025_01_16 = 45673;
    assert.equal(calculated?.[1], SERIAL_2025_01_16);
  });
});

/** Limits of `cells` cells and no row limit. */
const cellsOnly = (cells: number): ImportLimits => ({ cells, rows: Number.POSITIVE_INFINITY });

describe("csvSheetData", () => {
  it("types each field and leaves a blank for an empty one", () => {
    assert.deepEqual(csvSheetData([["Name", "Qty"], ["pen", "3"], ["", "TRUE"], []], cellsOnly(100)), {
      data: [[{ v: "Name" }, { v: "Qty" }], [{ v: "pen" }, { v: 3 }], [null, { v: true }], []],
      totalRows: 4,
      keptRows: 4,
    });
  });
  it("is one empty row for an empty CSV", () => {
    assert.deepEqual(csvSheetData([], cellsOnly(100)), { data: [[]], totalRows: 0, keptRows: 0 });
  });
  it("keeps the leading rows that fit in the cell limit", () => {
    const grid = [
      ["a", "b"],
      ["c", "d"],
      ["e", "f"],
    ];
    assert.equal(csvSheetData(grid, cellsOnly(4)).keptRows, 2);
    assert.equal(csvSheetData(grid, cellsOnly(5)).keptRows, 2);
    assert.equal(csvSheetData(grid, cellsOnly(6)).keptRows, 3);
    assert.equal(csvSheetData(grid, cellsOnly(1)).keptRows, 0);
    assert.deepEqual(csvSheetData(grid, cellsOnly(1)).data, [[]]);
  });
  it("keeps no more rows than the row limit, however few cells they hold", () => {
    const grid = [["a"], ["b"], ["c"], ["d"]];
    assert.equal(csvSheetData(grid, { cells: 100, rows: 2 }).keptRows, 2);
    assert.equal(csvSheetData(grid, { cells: 3, rows: 2 }).keptRows, 2);
    assert.equal(csvSheetData(grid, { cells: 1, rows: 2 }).keptRows, 1);
    assert.equal(csvSheetData(grid, { cells: 100, rows: 4 }).keptRows, 4);
    assert.equal(csvSheetData(grid, { cells: 100, rows: 0 }).keptRows, 0);
  });
  it("does not let a short row after the cut back in", () => {
    assert.equal(csvSheetData([["a", "b", "c"], ["d", "e", "f"], ["g"]], cellsOnly(4)).keptRows, 1);
  });
});
