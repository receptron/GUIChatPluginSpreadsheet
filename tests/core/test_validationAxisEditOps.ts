// Data validation through the insertRows, deleteRows, insertColumns and deleteColumns edits: a rule's
// range, formulas and source move with the cells, shrink with a deleted row or column, and a rule whose
// every cell is deleted goes.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.js";
import { readEdits } from "../../src/core/editRequests.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const RULES = [
  { range: "B2:B3", type: "list", source: "=$D$1:$D$2" },
  { range: "C2", type: "custom", formula: "C2>B2" },
];

const workbook = (): SpreadsheetSheet[] => [
  {
    name: "Data",
    data: [
      [{ v: "a" }, { v: "b" }, { v: "c" }, { v: "x" }],
      [{ v: 1 }, { v: 2 }, { v: 3 }, { v: "y" }],
      [{ v: 4 }, { v: 5 }, { v: 6 }],
    ],
    validations: RULES,
  },
  { name: "Other", data: [[{ v: 1 }]], validations: [{ range: "A1", type: "wholeNumber", operator: ">", value: 0 }] },
];

/** The validations of each sheet after `edits`. */
function validationsAfter(edits: unknown[]): unknown[] {
  const read = readEdits(edits);
  assert.deepEqual(read.problems, []);
  const outcome = applyWorkbookEdits(workbook(), read.requests);
  if (!outcome.ok) return assert.fail(outcome.problems.join(" | "));
  return outcome.sheets.map((sheet) => sheet.validations);
}

const OTHER = [{ range: "A1", type: "wholeNumber", operator: ">", value: 0 }];

describe("data validation follows the row and column edits", () => {
  it("moves down with an inserted row and right with an inserted column, source and formula too", () => {
    assert.deepEqual(validationsAfter([{ op: "insertRows", range: "Data!1" }]), [
      [
        { range: "B3:B4", type: "list", source: "=$D$2:$D$3" },
        { range: "C3", type: "custom", formula: "C3>B3" },
      ],
      OTHER,
    ]);
    assert.deepEqual(validationsAfter([{ op: "insertColumns", range: "Data!A" }]), [
      [
        { range: "C2:C3", type: "list", source: "=$E$1:$E$2" },
        { range: "D2", type: "custom", formula: "D2>C2" },
      ],
      OTHER,
    ]);
  });

  it("grows with a row inserted inside its range, and leaves a rule before the change where it is", () => {
    assert.deepEqual(validationsAfter([{ op: "insertRows", range: "Data!3" }]), [[{ range: "B2:B4", type: "list", source: "=$D$1:$D$2" }, RULES[1]], OTHER]);
  });

  it("shrinks with a deleted row, and a rule whose every cell is deleted goes", () => {
    assert.deepEqual(validationsAfter([{ op: "deleteRows", range: "Data!2" }]), [[{ range: "B2:B2", type: "list", source: "=$D$1:$D$1" }], OTHER]);
    assert.deepEqual(validationsAfter([{ op: "deleteColumns", range: "Data!C" }]), [[{ range: "B2:B3", type: "list", source: "=$C$1:$C$2" }], OTHER]);
  });

  it("drops the rule on a deleted column, and turns a formula pointing into it into #REF!, as a cell's formula would", () => {
    const [shifted] = validationsAfter([{ op: "deleteColumns", range: "Data!B" }]);
    assert.deepEqual(shifted, [{ range: "B2", type: "custom", formula: "B2>#REF!" }]);
  });
});
