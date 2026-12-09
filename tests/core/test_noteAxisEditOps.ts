// Notes through the insertRows, deleteRows, insertColumns and deleteColumns edits: a note moves with
// its cell, goes with a deleted row or column, and an insert that would push one past the grid is refused.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.js";
import { readEdits } from "../../src/core/editRequests.js";
import { EXCEL_COLUMNS, EXCEL_ROWS } from "../../src/engine/excelGrid.js";
import { indexToColumn } from "../../src/engine/parser.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const notesOn = (notes: unknown): SpreadsheetSheet[] => [
  {
    name: "Data",
    data: [
      [{ v: "a" }, { v: "b" }],
      [{ v: 1 }, { v: 2 }],
      [{ v: 3 }, { v: 4 }],
    ],
    notes,
  },
  { name: "Other", data: [[{ v: "x" }]], notes: [{ cell: "B3", text: "on another sheet" }] },
];

const NOTES = [
  { cell: "A1", text: "header" },
  { cell: "B2", text: "first" },
  { cell: "B3", text: "second" },
];

/** The notes of each sheet after `edits`, or the problems that refused them. */
function notesAfter(edits: unknown[], notes: unknown = NOTES): unknown[] | string[] {
  const read = readEdits(edits);
  assert.deepEqual(read.problems, []);
  const outcome = applyWorkbookEdits(notesOn(notes), read.requests);
  return outcome.ok ? outcome.sheets.map((sheet) => sheet.notes) : outcome.problems;
}

const OTHER = [{ cell: "B3", text: "on another sheet" }];

describe("notes follow the row and column edits", () => {
  it("move down with an inserted row and right with an inserted column, those before it staying", () => {
    assert.deepEqual(notesAfter([{ op: "insertRows", range: "Data!2" }]), [
      [
        { cell: "A1", text: "header" },
        { cell: "B3", text: "first" },
        { cell: "B4", text: "second" },
      ],
      OTHER,
    ]);
    assert.deepEqual(notesAfter([{ op: "insertColumns", range: "Data!B:C" }]), [
      [
        { cell: "A1", text: "header" },
        { cell: "D2", text: "first" },
        { cell: "D3", text: "second" },
      ],
      OTHER,
    ]);
  });

  it("go with a deleted row or column, and the notes after it move back", () => {
    assert.deepEqual(notesAfter([{ op: "deleteRows", range: "Data!2" }]), [
      [
        { cell: "A1", text: "header" },
        { cell: "B2", text: "second" },
      ],
      OTHER,
    ]);
    assert.deepEqual(notesAfter([{ op: "deleteColumns", range: "Data!B" }]), [[{ cell: "A1", text: "header" }], OTHER]);
  });

  it("keep an entry that is not one cell as written, and leave a sheet without notes without them", () => {
    const kept = [{ cell: "A1:B2", text: "a range" }, { text: "no cell" }];
    assert.deepEqual(notesAfter([{ op: "insertRows", range: "Data!1" }], kept), [kept, OTHER]);
    const outcome = applyWorkbookEdits([{ name: "Data", data: [[{ v: 1 }], [{ v: 2 }]] }], readEdits([{ op: "deleteRows", range: "Data!1" }]).requests);
    assert.ok(outcome.ok);
    assert.equal("notes" in (outcome.sheets[0] ?? {}), false);
  });

  it("refuse an insert that would push a note past the grid, as for a written cell", () => {
    const lastRow = [{ cell: `A${EXCEL_ROWS}`, text: "at the bottom" }];
    const lastColumn = [{ cell: `${indexToColumn(EXCEL_COLUMNS - 1)}1`, text: "at the right" }];
    assert.match(String(notesAfter([{ op: "insertRows", range: "Data!2" }], lastRow)), /notes past the sheet's last row/);
    assert.match(String(notesAfter([{ op: "insertColumns", range: "Data!B" }], lastColumn)), /notes past the sheet's last column/);
    assert.deepEqual(notesAfter([{ op: "deleteRows", range: "Data!2" }], lastRow), [[{ cell: `A${EXCEL_ROWS - 1}`, text: "at the bottom" }], OTHER]);
  });
});
