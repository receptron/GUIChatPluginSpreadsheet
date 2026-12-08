import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pivotProblems, pivotProblemsNote } from "../../src/core/pivotProblems.js";
import { VALUE_ERROR } from "../../src/engine/spreadsheet-errors.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const DATA: SpreadsheetSheet = {
  name: "Data",
  data: [
    [{ v: "Region" }, { v: "Sales" }],
    [{ v: "East" }, { v: 1 }],
  ],
};
const PIVOT = { source: "Data!A1:B9", at: "A1", rows: ["region"], values: ["SALES"] };
const sheetWith = (pivots: unknown, data: SpreadsheetSheet["data"] = []): SpreadsheetSheet => ({ name: "P", data, pivots });

describe("pivotProblems", () => {
  it("finds nothing for pivots that read, have a free anchor and name fields the header holds without case", () => {
    assert.deepEqual(pivotProblems([DATA, sheetWith([PIVOT])]), { count: 0, samples: [] });
    assert.deepEqual(pivotProblems([DATA]), { count: 0, samples: [] });
    assert.equal(pivotProblemsNote(pivotProblems([DATA])), "");
  });

  it("names a pivot it cannot read, one whose anchor holds something, and fields the header lacks", () => {
    const found = pivotProblems([
      DATA,
      sheetWith(
        [PIVOT, { ...PIVOT, rows: [] }, { ...PIVOT, at: "B1" }, { ...PIVOT, at: "E1", rows: ["Area"], columns: ["Quarter"] }],
        [[{ v: "" }, { v: "x" }]],
      ),
    ]);
    assert.deepEqual(found.samples, [
      'P: pivot 2: "rows" must list at least one field name',
      "P: pivot at B1: B1 holds something, so the pivot is not drawn",
      `P: pivot at E1: Data!A1:B9's header row has no field "Area", "Quarter"`,
    ]);
    assert.match(pivotProblemsNote(found), /^ 3 pivot problem\(s\): P: pivot 2: /);
  });

  it("names a pivot whose anchor an earlier pivot takes, and one whose source names no sheet", () => {
    const found = pivotProblems([DATA, sheetWith([PIVOT, { ...PIVOT, rows: ["Sales"] }, { ...PIVOT, at: "E1", source: "Missing!A1:B9" }])]);
    assert.deepEqual(found.samples, [
      "P: pivot at A1: an earlier pivot is drawn at A1, so this one is not",
      "P: pivot at E1: Missing!A1:B9 names a sheet the workbook does not have",
    ]);
    assert.equal(pivotProblems([DATA, sheetWith([PIVOT, { ...PIVOT, at: "E1" }])]).count, 0);
  });

  it("names a pivot whose anchor calculates to an error when the stored cells give no reason, and asks only then", () => {
    const asked: string[] = [];
    const drawn = (error: unknown) => (sheet: number, pivot: { at: string }) => {
      asked.push(`${sheet}:${pivot.at}`);
      return error;
    };
    const computed = { name: "Data", data: [[{ v: '="Region"' }, { v: "Sales" }]] };
    const sheets = [
      computed,
      sheetWith([
        { ...PIVOT, rows: ["Area"] },
        { ...PIVOT, at: "E1", source: "Missing!A1:B9" },
      ]),
    ];
    assert.deepEqual(pivotProblems(sheets, drawn(VALUE_ERROR)).samples, [
      "P: pivot at A1: it draws #VALUE!",
      "P: pivot at E1: Missing!A1:B9 names a sheet the workbook does not have",
    ]);
    assert.deepEqual(asked, ["1:A1"]);
    assert.equal(pivotProblems(sheets.slice(0, 1).concat(sheetWith([PIVOT])), drawn("Region")).count, 0);
    assert.equal(pivotProblems([computed, sheetWith([{ ...PIVOT, rows: ["Area"] }])]).count, 0);
  });

  it("reads a source on the pivot's own sheet, and leaves alone a header it cannot tell from stored cells", () => {
    const own = { name: "P", data: [[{ v: "Region" }, { v: "Sales" }]], pivots: [{ ...PIVOT, source: "A1:B9", at: "D1", rows: ["Area"] }] };
    assert.equal(pivotProblems([own]).count, 1);
    const computed = { name: "Data", data: [[{ v: '="Region"' }, { v: "Sales" }]] };
    assert.equal(pivotProblems([computed, sheetWith([{ ...PIVOT, rows: ["Area"] }])]).count, 0);
    assert.equal(pivotProblems([{ name: "Data", data: [] }, sheetWith([{ ...PIVOT, rows: ["Area"] }])]).count, 0);
  });
});
