// A sheet's data validation follows its cells when rows or columns are inserted or deleted, and its
// formulas and list sources follow a renamed or deleted sheet.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withAxisChange } from "../../src/core/axisEdit.ts";
import { withSheetDeleted, withSheetRenamed } from "../../src/core/sheetEdit.ts";
import { readValidations } from "../../src/core/dataValidation.ts";
import type { SheetAxisChange } from "../../src/engine/referenceShift.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";

const RULES = [
  { range: "B2:B4", type: "list", source: "=$H$1:$H$3" },
  { range: "C2:C4", type: "custom", formula: "C2<=D2" },
  { range: "D2", type: "decimal", value: 0, value2: "=$E$1" },
  { range: "E2:E3", type: "list", source: "Lists!A1:A3" },
];
const workbook = (): SpreadsheetSheet[] => [
  { name: "S", data: [[1]], validations: RULES },
  { name: "Lists", data: [["Low"], ["High"], ["Mid"]] },
];
const change = (axis: SheetAxisChange["axis"], kind: SheetAxisChange["kind"], at: number, count = 1, sheet = "S"): SheetAxisChange => ({
  sheet,
  axis,
  kind,
  at,
  count,
});
const done = (result: SpreadsheetSheet[] | string): SpreadsheetSheet[] => (typeof result === "string" ? assert.fail(result) : result);

describe("withAxisChange and data validation", () => {
  it("moves each range, its formulas and its source on the sheet with the inserted row", () => {
    assert.deepEqual(done(withAxisChange(workbook(), change("row", "insert", 1)))[0]?.validations, [
      { range: "B3:B5", type: "list", source: "=$H$2:$H$4" },
      { range: "C3:C5", type: "custom", formula: "C3<=D3" },
      { range: "D3", type: "decimal", value: 0, value2: "=$E$2" },
      { range: "E3:E4", type: "list", source: "Lists!A1:A3" },
    ]);
  });

  it("moves a source on the sheet that changed, and drops a rule whose every cell is deleted", () => {
    assert.deepEqual(done(withAxisChange(workbook(), change("row", "insert", 1, 2, "Lists")))[0]?.validations, [
      RULES[0],
      RULES[1],
      RULES[2],
      { range: "E2:E3", type: "list", source: "Lists!A3:A5" },
    ]);
    const deleted = done(withAxisChange(workbook(), change("column", "delete", 4)))[0]?.validations;
    assert.deepEqual(Array.isArray(deleted) ? deleted.map((rule: { range?: unknown }) => rule.range) : deleted, ["B2:B4", "C2:C4", "D2:D3"]);
  });

  it("rewrites formulas and relative sources for the first cell left when the range's top-left is deleted, and the rules still read", () => {
    const shifted = done(withAxisChange(workbook(), change("row", "delete", 2)))[0];
    // E3 read Lists!A2:A4 (a relative source moves cell by cell); once E3 is the top-left, the source says so.
    assert.deepEqual(shifted?.validations, [
      { range: "B2:B3", type: "list", source: "=$H$1:$H$2" },
      { range: "C2:C3", type: "custom", formula: "C2<=D2" },
      { range: "E2:E2", type: "list", source: "Lists!A2:A4" },
    ]);
    assert.deepEqual(readValidations(shifted?.validations, 3).problems, []);
  });
});

describe("sheet edits and data validation", () => {
  it("renames a sheet in a list's source and a formula", () => {
    const renamed = done(withSheetRenamed(workbook(), 1, "Choices"))[0]?.validations;
    assert.deepEqual(Array.isArray(renamed) ? renamed[3] : renamed, { range: "E2:E3", type: "list", source: "Choices!A1:A3" });
  });

  it("turns a source on a deleted sheet into #REF!, which the reader names and leaves out", () => {
    const after = done(withSheetDeleted(workbook(), 1))[0];
    const read = readValidations(after?.validations, 4);
    assert.equal(read.validations.length, 3);
    assert.match(read.problems.join(" "), /rule 4: source "#REF!/);
  });
});
