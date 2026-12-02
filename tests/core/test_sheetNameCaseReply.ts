// What presentSpreadsheet tells an agent when a sheet name is written in another case (#485): the
// cells it asks about, and the cells formulas read, are found as Excel finds them, without case.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { explainCells } from "../../src/core/explainCells.js";
import { dependentCells } from "../../src/core/dependentCells.js";
import { goalSeekCells } from "../../src/core/goalSeekCells.js";
import { calculationErrors, calculationErrorsNote } from "../../src/core/calculationErrors.js";
import { calculatedRange } from "../../src/core/rangeValues.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

type Written = string | number;
const sheet = (name: string, rows: Written[][]): SpreadsheetSheet => ({ name, data: rows.map((row) => row.map((v) => ({ v }))) });

const WORKBOOK = [
  sheet("Summary", [["=data!A1*2", "=SUM(DATA!A1:A2)", "=data!B1+1"]]),
  sheet("Data", [
    [5, "=1/0"],
    [7, ""],
  ]),
];

describe("a sheet name written in another case", () => {
  it("is found for a cell explain is asked about, and the cells read are named as the workbook spells them", () => {
    assert.deepEqual(explainCells(WORKBOOK, ["summary!A1", "Summary!B1"]), [
      "Summary!A1 = 10, from =data!A1*2. It reads Data!A1 = 5.",
      "Summary!B1 = 12, from =SUM(DATA!A1:A2). It reads Data!A1:A2 (2 cells: 2 number): 5, 7.",
    ]);
  });

  it("does not name a cell's own sheet, written in another case, in what it reads", () => {
    const own = [sheet("Summary", [[3, "=summary!A1+1"]])];
    assert.deepEqual(explainCells(own, ["Summary!B1"]), ["Summary!B1 = 4, from =summary!A1+1. It reads A1 = 3."]);
  });

  it("finds the formulas that read a cell", () => {
    assert.deepEqual(dependentCells(WORKBOOK, ["data!A1"]), [
      "Cells that read Data!A1 (2 in all): Summary!A1 = 10, from =data!A1*2; Summary!B1 = 12, from =SUM(DATA!A1:A2).",
    ]);
  });

  it("finds the goal and changing cells of a goal seek", () => {
    assert.deepEqual(goalSeekCells(WORKBOOK, [{ cell: "summary!A1", value: 20, changing: "DATA!A1" }]), [
      "Goal seek: Summary!A1 = 20 when Data!A1 = 10 (Summary!A1 is then 20; 3 calculations). The workbook is unchanged.",
    ]);
  });

  it("follows an error back to the cell it starts from", () => {
    const note = calculationErrorsNote(calculationErrors(WORKBOOK));
    assert.match(note, /The errors start in 1 cell\(s\): Data!B1 = #DIV\/0! \(=1\/0\), which 1 other formula cell\(s\) take their error from\./);
  });

  it("closes a circular reference the reply names", () => {
    const note = calculationErrorsNote(calculationErrors([sheet("A", [["=b!A1+1"]]), sheet("B", [["=a!A1+1"]])]));
    assert.match(note, /1 circular reference\(s\).*: A!A1, B!A1\./);
  });

  it("reads the range a caller names", () => {
    assert.deepEqual(calculatedRange(WORKBOOK, "data!A1:A2"), [[5], [7]]);
  });
});
